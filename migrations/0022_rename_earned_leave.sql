-- Earned Leave is renamed to Casual Leave (which now carries the 10-day yearly quota).
UPDATE leaves SET leave_type = 'Casual Leave' WHERE leave_type = 'Earned Leave';
