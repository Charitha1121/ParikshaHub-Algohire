ALTER TABLE department_notifications DROP CONSTRAINT IF EXISTS department_notifications_pkey;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'department_notifications'::regclass
      AND contype = 'p'
  ) THEN
    ALTER TABLE department_notifications ADD PRIMARY KEY (notification_id);
  END IF;
END $$;
