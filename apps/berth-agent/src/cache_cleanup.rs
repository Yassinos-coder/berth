//! Empties Docker's build cache every night at the server's local midnight.
//! It runs inside the agent, not from the host's crontab, so it can wait for
//! builds in progress instead of pulling the cache out from under them.

use std::time::Duration;

use tokio::process::Command;

use crate::docker::DockerReconciler;

const DAY: Duration = Duration::from_secs(24 * 60 * 60);

pub fn start(reconciler: DockerReconciler) {
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(until_next_midnight().await).await;
            match reconciler.clear_build_cache().await {
                Ok(()) => eprintln!("[berth-agent] nightly build cache cleanup done"),
                Err(error) => {
                    eprintln!("[berth-agent] nightly build cache cleanup failed: {error}")
                }
            }
            // A timer that fires a moment early must not clean twice.
            tokio::time::sleep(Duration::from_secs(60)).await;
        }
    });
}

async fn until_next_midnight() -> Duration {
    // `date` knows the server's time zone and its daylight saving changes.
    let midnight = Command::new("date")
        .args(["-d", "tomorrow 00:00", "+%s"])
        .output()
        .await
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .and_then(|text| text.trim().parse::<u64>().ok());
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs());
    delay_until(midnight, now)
}

/// Falls back to a day when the next midnight cannot be worked out.
fn delay_until(midnight: Option<u64>, now: u64) -> Duration {
    match midnight.and_then(|midnight| midnight.checked_sub(now)) {
        // Longer than a day and a daylight saving hour means the answer is wrong.
        Some(seconds) if seconds > 0 && seconds <= 25 * 60 * 60 => Duration::from_secs(seconds),
        _ => DAY,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waits_until_midnight_and_a_day_when_that_is_unknown() {
        assert_eq!(
            delay_until(Some(1_000_600), 1_000_000),
            Duration::from_secs(600)
        );
        assert_eq!(delay_until(None, 1_000_000), DAY);
        assert_eq!(delay_until(Some(999_000), 1_000_000), DAY);
        assert_eq!(delay_until(Some(2_000_000), 1_000_000), DAY);
    }
}
