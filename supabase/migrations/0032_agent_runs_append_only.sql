-- 0032: an agent finishes its own running run once and cannot rewrite the log afterwards
-- (audit finding L5). Until now an agent role could change the status and summary of any of
-- its past runs. The pipeline role keeps its own policy (0006) and is not affected.

drop policy agent_runs_own_update on public.agent_runs;
create policy agent_runs_own_update on public.agent_runs for update
  to agent_scout, agent_auditor, agent_dispute, agent_guide, agent_factcheck, agent_outreach, agent_analyst, agent_ops
  using (agent = public.current_agent() and status = 'running')
  with check (agent = public.current_agent());
