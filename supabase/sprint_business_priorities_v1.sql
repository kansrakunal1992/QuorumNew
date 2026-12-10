-- supabase/sprint_business_priorities_v1.sql
-- R1-3: business decisions (business / team / product) now offer "Revenue", "Customer retention" and "Execution risk"
-- under "What matters most here?" instead of Career growth / Security / Family.
--
-- sessions.optimization_priority has a CHECK constraint listing the original six values (sprint_prediction_layer.sql).
-- This widens it with the three new ones. The six original values keep their meaning; existing rows are untouched.
--
-- Safe to deploy the app first: until this runs, the checkpoint route saves 'other' instead of the new value (and logs a
-- warning), so nothing fails and nothing is lost for the rest of the session.

ALTER TABLE public.sessions
  DROP CONSTRAINT IF EXISTS sessions_optimization_priority_check;

ALTER TABLE public.sessions
  ADD CONSTRAINT sessions_optimization_priority_check
    CHECK (optimization_priority IS NULL OR optimization_priority IN
      ('career_growth', 'security', 'money', 'time_freedom', 'family', 'other',
       'revenue', 'customer_retention', 'execution_risk'));
