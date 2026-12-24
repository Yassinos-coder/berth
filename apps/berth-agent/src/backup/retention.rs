//! Which backups to let go: the newest of each of the last N days, weeks and months are kept.

use std::collections::HashSet;

use chrono::{DateTime, Datelike};

use super::types::{Keep, Record, Status, Trigger};

const SAFETY_KEPT: usize = 5;

/// Ids of the records of one service that have aged out. Backups a person took or uploaded
/// are never removed here, and neither is the newest good one.
pub fn expired(records: &[Record], keep: &Keep) -> Vec<String> {
    let mut sorted: Vec<&Record> = records
        .iter()
        .filter(|r| r.status != Status::Running)
        .collect();
    sorted.sort_by(|a, b| b.started_at.cmp(&a.started_at));

    let mut kept: HashSet<&str> = HashSet::new();
    let scheduled: Vec<&&Record> = sorted
        .iter()
        .filter(|r| {
            r.status == Status::Success && matches!(r.trigger, Trigger::Schedule | Trigger::Base)
        })
        .collect();
    if let Some(newest) = scheduled.first() {
        kept.insert(&newest.id);
    }
    for trigger in [Trigger::Schedule, Trigger::Base] {
        let of_kind: Vec<&&&Record> = scheduled.iter().filter(|r| r.trigger == trigger).collect();
        for (limit, period) in [(keep.daily, 0), (keep.weekly, 1), (keep.monthly, 2)] {
            let mut seen = HashSet::new();
            for record in &of_kind {
                let Ok(at) = DateTime::parse_from_rfc3339(&record.started_at) else {
                    kept.insert(&record.id);
                    continue;
                };
                let key = match period {
                    0 => (at.year(), at.ordinal()),
                    1 => (at.iso_week().year(), at.iso_week().week()),
                    _ => (at.year(), at.month()),
                };
                if seen.len() < limit as usize && seen.insert(key) {
                    kept.insert(&record.id);
                }
            }
        }
    }

    let safety: HashSet<&str> = sorted
        .iter()
        .filter(|r| r.trigger == Trigger::Safety)
        .take(SAFETY_KEPT)
        .map(|r| r.id.as_str())
        .collect();
    // Failed runs stay a week so the reason can be read.
    let cutoff = (chrono::Utc::now() - chrono::Duration::days(7)).to_rfc3339();

    sorted
        .iter()
        .filter(|r| match (r.status, r.trigger) {
            (Status::Failed, _) => r.started_at < cutoff,
            (_, Trigger::Manual | Trigger::Import) => false,
            (_, Trigger::Safety) => !safety.contains(r.id.as_str()),
            _ => !kept.contains(r.id.as_str()),
        })
        .map(|r| r.id.clone())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backup::types::{Engine, Format};

    fn record(id: &str, at: &str, trigger: Trigger) -> Record {
        Record {
            id: id.into(),
            policy_id: None,
            service_id: "s".into(),
            service_name: "db".into(),
            engine: Engine::Postgres,
            format: Format::Native,
            trigger,
            status: Status::Success,
            started_at: at.into(),
            finished_at: None,
            size_bytes: 1,
            sha256: None,
            verified: None,
            error: None,
            copies: Vec::new(),
            file_name: String::new(),
            locked_key: String::new(),
        }
    }

    #[test]
    fn keeps_the_newest_of_each_day_and_month_and_every_manual_one() {
        let records = vec![
            record("today-late", "2026-12-24T23:00:00+00:00", Trigger::Schedule),
            record(
                "today-early",
                "2026-12-24T01:00:00+00:00",
                Trigger::Schedule,
            ),
            record("yesterday", "2026-12-23T01:00:00+00:00", Trigger::Schedule),
            record("november", "2026-11-10T01:00:00+00:00", Trigger::Schedule),
            record("october", "2026-10-10T01:00:00+00:00", Trigger::Schedule),
            record("by-hand", "2025-01-01T01:00:00+00:00", Trigger::Manual),
        ];
        let mut gone = expired(
            &records,
            &Keep {
                daily: 2,
                weekly: 0,
                monthly: 2,
            },
        );
        gone.sort();
        assert_eq!(gone, vec!["october", "today-early"]);
    }

    #[test]
    fn never_removes_the_last_good_backup() {
        let records = vec![record(
            "only",
            "2020-01-01T00:00:00+00:00",
            Trigger::Schedule,
        )];
        assert!(expired(
            &records,
            &Keep {
                daily: 0,
                weekly: 0,
                monthly: 0
            }
        )
        .is_empty());
    }
}
