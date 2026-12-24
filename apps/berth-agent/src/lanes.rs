//! One lane per key: jobs for different keys run at the same time, jobs for
//! the same key run one after another, and only the newest one waits.

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use tokio::sync::watch;

type Job = Pin<Box<dyn Future<Output = ()> + Send>>;
type Runner<J> = dyn Fn(String, J) -> Job + Send + Sync;

/// A key in the map is busy; its value is the job waiting behind the running one.
type Waiting<J> = Mutex<HashMap<String, Option<J>>>;

pub struct Lanes<J> {
    waiting: Arc<Waiting<J>>,
    runner: Arc<Runner<J>>,
    active: Arc<watch::Sender<usize>>,
}

impl<J: Send + 'static> Lanes<J> {
    pub fn new<F, Fut>(run: F) -> Self
    where
        F: Fn(String, J) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = ()> + Send + 'static,
    {
        Self {
            waiting: Arc::new(Mutex::new(HashMap::new())),
            runner: Arc::new(move |key, job| Box::pin(run(key, job))),
            active: Arc::new(watch::Sender::new(0)),
        }
    }

    /// Starts `job` now if the key is idle. Otherwise it replaces whatever was
    /// waiting for that key, combined with it by `merge(older, newer)`.
    pub fn submit(&self, key: &str, job: J, merge: impl FnOnce(J, J) -> J) {
        let mut waiting = lock(&self.waiting);
        if let Some(slot) = waiting.get_mut(key) {
            *slot = Some(match slot.take() {
                Some(older) => merge(older, job),
                None => job,
            });
            return;
        }
        waiting.insert(key.to_string(), None);
        drop(waiting);
        self.active.send_modify(|count| *count += 1);

        let (waiting, runner, active) = (
            self.waiting.clone(),
            self.runner.clone(),
            self.active.clone(),
        );
        let key = key.to_string();
        tokio::spawn(async move {
            let mut next = Some(job);
            while let Some(job) = next {
                runner(key.clone(), job).await;
                let mut waiting = lock(&waiting);
                next = waiting.get_mut(&key).and_then(Option::take);
                if next.is_none() {
                    waiting.remove(&key);
                }
            }
            active.send_modify(|count| *count -= 1);
        });
    }

    pub fn busy_keys(&self) -> HashSet<String> {
        lock(&self.waiting).keys().cloned().collect()
    }

    /// Resolves once no lane is running.
    pub async fn idle(&self) {
        let mut active = self.active.subscribe();
        let _ = active.wait_for(|count| *count == 0).await;
    }
}

fn lock<J>(waiting: &Waiting<J>) -> MutexGuard<'_, HashMap<String, Option<J>>> {
    waiting.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;
    use tokio::sync::{mpsc, Semaphore};

    /// Each job reports that it started, then waits for one permit.
    fn gated() -> (
        Lanes<u32>,
        mpsc::UnboundedReceiver<(String, u32)>,
        Arc<Semaphore>,
    ) {
        let (started_tx, started_rx) = mpsc::unbounded_channel();
        let gate = Arc::new(Semaphore::new(0));
        let release = gate.clone();
        let lanes = Lanes::new(move |key, job| {
            let (started, gate) = (started_tx.clone(), gate.clone());
            async move {
                let _ = started.send((key, job));
                if let Ok(permit) = gate.acquire().await {
                    permit.forget();
                }
            }
        });
        (lanes, started_rx, release)
    }

    async fn next(started: &mut mpsc::UnboundedReceiver<(String, u32)>) -> Option<(String, u32)> {
        tokio::time::timeout(Duration::from_millis(200), started.recv())
            .await
            .ok()
            .flatten()
    }

    fn newest(_older: u32, newer: u32) -> u32 {
        newer
    }

    #[tokio::test]
    async fn different_services_run_at_the_same_time() {
        let (lanes, mut started, _release) = gated();

        lanes.submit("api", 1, newest);
        lanes.submit("web", 1, newest);

        let mut running = vec![next(&mut started).await, next(&mut started).await];
        running.sort();
        assert_eq!(
            running,
            vec![Some(("api".into(), 1)), Some(("web".into(), 1))]
        );
    }

    #[tokio::test]
    async fn the_same_service_waits_and_only_its_newest_job_runs_next() {
        let (lanes, mut started, release) = gated();

        lanes.submit("api", 1, newest);
        assert_eq!(next(&mut started).await, Some(("api".into(), 1)));
        lanes.submit("api", 2, newest);
        lanes.submit("api", 3, newest);
        assert_eq!(next(&mut started).await, None);

        release.add_permits(1);
        assert_eq!(next(&mut started).await, Some(("api".into(), 3)));

        release.add_permits(1);
        lanes.idle().await;
        assert!(lanes.busy_keys().is_empty());
        assert_eq!(next(&mut started).await, None);
    }
}
