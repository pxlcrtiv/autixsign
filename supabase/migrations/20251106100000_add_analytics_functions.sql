CREATE OR REPLACE FUNCTION get_daily_user_signups()
RETURNS TABLE(day date, count bigint) AS $$
BEGIN
  RETURN QUERY
  SELECT date_trunc('day', created_at)::date as day, count(id)
  FROM auth.users
  GROUP BY day
  ORDER BY day ASC;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION get_daily_document_stats()
RETURNS TABLE(day date, created bigint, signed bigint, completed bigint) AS $$
BEGIN
  RETURN QUERY
  WITH daily_docs AS (
    SELECT date_trunc('day', created_at)::date as day, 
           status,
           count(id) as status_count
    FROM documents
    GROUP BY day, status
  )
  SELECT 
    d.day,
    COALESCE(SUM(CASE WHEN d.status = 'draft' THEN d.status_count ELSE 0 END), 0) as created,
    COALESCE(SUM(CASE WHEN d.status = 'signed' THEN d.status_count ELSE 0 END), 0) as signed,
    COALESCE(SUM(CASE WHEN d.status = 'completed' THEN d.status_count ELSE 0 END), 0) as completed
  FROM daily_docs d
  GROUP BY d.day
  ORDER BY d.day ASC;
END;
$$ LANGUAGE plpgsql;
