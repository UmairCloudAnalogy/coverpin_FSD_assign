import type {
  PermitScheduleDto,
  PermitScheduleState,
  PermitStatus,
  ScheduleResultDto,
} from '@coverpin/shared';
import { DayNumber, dayToIso, isoToDay } from '../../common/utils/calendar-date';
import { DependencyGraph } from '../rules-engine/dependency-graph';

export interface SchedulePermitInput {
  projectPermitId: string;
  code: string;
  name: string;
  status: PermitStatus;
  leadTimeDays: number;
  prerequisites: readonly string[];
  /** ISO YYYY-MM-DD */
  filedAt: string | null;
  approvedAt: string | null;
}

export interface ScheduleInput {
  projectStartDate: string;
  /** "Today" in the business timezone - injected for determinism/testability. */
  asOfDate: string;
  plannedOpeningDate?: string | null;
  permits: readonly SchedulePermitInput[];
}

export const SCHEDULING_ASSUMPTIONS: readonly string[] = [
  'Lead times are calendar days (weekends and public holidays are not excluded).',
  'Permits without prerequisites can be filed on the project start date and are processed in parallel.',
  'A permit can be filed only on the day its last prerequisite is approved: Finish(P) = max(Finish(prerequisites)) + LeadTime(P).',
  'Permits are never scheduled to start before today; a past project start date is moved forward to today for not-started permits.',
  'Approved permits are complete and add no further time.',
  'Filed permits finish at filing date + lead time; if that date has passed without approval the permit is overdue and expected no earlier than today.',
  'Rejected permits block themselves and every dependent permit, so no opening date is promised until they are resubmitted.',
  'The store can open on the day the last required permit is approved.',
];

interface NodeResult {
  input: SchedulePermitInput;
  state: PermitScheduleState;
  start: DayNumber | null;
  finish: DayNumber | null;
  /** Remaining processing days as seen by the backward pass. */
  duration: number;
  blockedBy: string[];
}

/**
 * Pure critical-path (CPM) scheduler over the permit dependency DAG.
 * Never sums lead times; the opening date is driven by the longest dependency chain.
 */
export class ScheduleCalculator {
  calculate(input: ScheduleInput): ScheduleResultDto {
    const result = this.run(input);
    if (result.outcome === 'BLOCKED') {
      // Informational what-if: rejected permits resubmitted today with full lead time.
      const projection = this.run({
        ...input,
        permits: input.permits.map((p) =>
          p.status === 'REJECTED'
            ? { ...p, status: 'NOT_STARTED', filedAt: null, approvedAt: null }
            : p,
        ),
      });
      result.resubmissionProjection = {
        estimatedOpeningDate: projection.estimatedOpeningDate!,
        criticalPath: projection.criticalPath,
        assumption: `Assumes every rejected permit is resubmitted on ${input.asOfDate} and needs its full lead time again.`,
      };
    }
    return result;
  }

  private run(input: ScheduleInput): ScheduleResultDto {
    const projectStart = isoToDay(input.projectStartDate);
    const asOf = isoToDay(input.asOfDate);
    const floor = Math.max(projectStart, asOf);
    const warnings: string[] = [];

    const graph = DependencyGraph.validated(
      input.permits.map((p) => ({ code: p.code, prerequisites: p.prerequisites })),
    );
    const byCode = new Map(input.permits.map((p) => [p.code, p]));
    const nameOf = (code: string) => byCode.get(code)?.name ?? code;
    const nodes = new Map<string, NodeResult>();
    const order = graph.topologicalOrder();

    if (projectStart < asOf && input.permits.some((p) => p.status === 'NOT_STARTED')) {
      warnings.push(
        `Project start date ${input.projectStartDate} is in the past; not-started permits are scheduled from ${input.asOfDate}.`,
      );
    }

    // ---- Forward pass -------------------------------------------------------
    for (const code of order) {
      const p = byCode.get(code)!;
      const prereqNodes = graph.prerequisitesOf(code).map((c) => nodes.get(c)!);

      const blockedBy = new Set<string>();
      for (const pre of prereqNodes) {
        if (pre.input.status === 'REJECTED') blockedBy.add(pre.input.code);
        pre.blockedBy.forEach((b) => blockedBy.add(b));
      }
      if (p.status === 'REJECTED' || blockedBy.size > 0) {
        nodes.set(code, {
          input: p,
          state: 'BLOCKED',
          start: null,
          finish: null,
          duration: 0,
          blockedBy: [...blockedBy],
        });
        continue;
      }

      const prereqFinish = prereqNodes.length
        ? Math.max(...prereqNodes.map((n) => n.finish!))
        : Number.NEGATIVE_INFINITY;

      if (p.status === 'APPROVED') {
        const approved = isoToDay(p.approvedAt ?? p.filedAt ?? input.projectStartDate);
        const unapproved = prereqNodes
          .filter((n) => n.state !== 'COMPLETED')
          .map((n) => n.input.code);
        if (unapproved.length) {
          warnings.push(
            `${p.name} is approved although prerequisite(s) ${unapproved.map(nameOf).join(', ')} are not; verify the record.`,
          );
        }
        nodes.set(code, {
          input: p,
          state: 'COMPLETED',
          start: p.filedAt ? isoToDay(p.filedAt) : approved,
          finish: approved,
          duration: 0,
          blockedBy: [],
        });
        continue;
      }

      if (p.status === 'FILED') {
        const filed = isoToDay(p.filedAt ?? input.asOfDate);
        const expected = filed + p.leadTimeDays;
        const finish = Math.max(expected, asOf, prereqFinish);
        let state: PermitScheduleState = 'IN_PROGRESS';
        if (expected < asOf) {
          state = 'OVERDUE';
          warnings.push(
            `${p.name} was expected by ${dayToIso(expected)} (filed ${dayToIso(filed)} + ${p.leadTimeDays} days) but is not approved yet; assuming approval no earlier than ${input.asOfDate}.`,
          );
        }
        if (prereqFinish > expected) {
          warnings.push(
            `${p.name} was filed before its prerequisites were approved; its completion is held until they are.`,
          );
        }
        nodes.set(code, {
          input: p,
          state,
          start: filed,
          finish,
          duration: finish - Math.max(asOf, prereqFinish),
          blockedBy: [],
        });
        continue;
      }

      // NOT_STARTED
      const start = Math.max(floor, prereqFinish);
      nodes.set(code, {
        input: p,
        state: 'SCHEDULED',
        start,
        finish: start + p.leadTimeDays,
        duration: p.leadTimeDays,
        blockedBy: [],
      });
    }

    const all = order.map((c) => nodes.get(c)!);
    const blocked = all.filter((n) => n.state === 'BLOCKED');
    const active = all.filter((n) => n.state !== 'BLOCKED');
    const isComplete = all.every((n) => n.state === 'COMPLETED');

    let end: DayNumber | null = null;
    if (blocked.length === 0) {
      end = Math.max(projectStart, ...active.map((n) => n.finish!));
    }

    // ---- Backward pass (slack) + critical path -----------------------------
    const slack = new Map<string, number>();
    const criticalPath: string[] = [];
    if (end !== null && !isComplete) {
      const latestStart = new Map<string, number>();
      for (const code of [...order].reverse()) {
        const n = nodes.get(code)!;
        if (n.state === 'COMPLETED') continue;
        const deps = graph.dependentsOf(code).filter((d) => latestStart.has(d));
        const lf = deps.length ? Math.min(...deps.map((d) => latestStart.get(d)!)) : end;
        latestStart.set(code, lf - n.duration);
        slack.set(code, lf - n.finish!);
      }
      // Trace the binding chain backwards from the permit that finishes last.
      let current = all.find((n) => n.state !== 'COMPLETED' && n.finish === end);
      while (current) {
        criticalPath.unshift(current.input.code);
        const bindingStart = current.finish! - current.duration;
        current = graph
          .prerequisitesOf(current.input.code)
          .map((c) => nodes.get(c)!)
          .find((pre) => pre.state !== 'COMPLETED' && pre.finish === bindingStart);
      }
    }
    const critical = new Set(criticalPath);

    // ---- Assemble -----------------------------------------------------------
    const permits: PermitScheduleDto[] = all.map((n) => ({
      code: n.input.code,
      name: n.input.name,
      projectPermitId: n.input.projectPermitId,
      status: n.input.status,
      state: n.state,
      leadTimeDays: n.input.leadTimeDays,
      prerequisites: [...n.input.prerequisites],
      earliestStartDate: n.start === null ? null : dayToIso(n.start),
      estimatedCompletionDate: n.finish === null ? null : dayToIso(n.finish),
      remainingDays:
        n.finish === null ? null : n.state === 'COMPLETED' ? 0 : Math.max(0, n.finish - asOf),
      slackDays: slack.get(n.input.code) ?? null,
      isCritical: critical.has(n.input.code),
      blockedBy: n.blockedBy,
    }));

    const blockedPermits = blocked.map((n) =>
      n.input.status === 'REJECTED'
        ? {
            code: n.input.code,
            reason: 'Rejected - must be resubmitted and approved',
            blockedBy: n.blockedBy,
          }
        : {
            code: n.input.code,
            reason: `Waiting on rejected prerequisite(s): ${n.blockedBy.map(nameOf).join(', ')}`,
            blockedBy: n.blockedBy,
          },
    );
    for (const n of blocked.filter((b) => b.input.status === 'REJECTED')) {
      const dependents = graph.transitiveDependentsOf(n.input.code);
      warnings.push(
        `${n.input.name} was rejected${dependents.length ? `; ${dependents.map(nameOf).join(', ')} cannot proceed until it is resubmitted and approved` : ''}.`,
      );
    }

    const unresolvedDependencies = all
      .filter((n) => n.state !== 'COMPLETED')
      .map((n) => ({
        code: n.input.code,
        waitingOn: graph
          .prerequisitesOf(n.input.code)
          .filter((c) => nodes.get(c)!.state !== 'COMPLETED'),
      }))
      .filter((u) => u.waitingOn.length > 0);

    if (end !== null && input.plannedOpeningDate) {
      const planned = isoToDay(input.plannedOpeningDate);
      if (end > planned) {
        warnings.push(
          `Estimated opening ${dayToIso(end)} is ${end - planned} day(s) later than the planned opening ${input.plannedOpeningDate}.`,
        );
      }
    }

    return {
      outcome: blocked.length ? 'BLOCKED' : isComplete ? 'COMPLETE' : 'SCHEDULED',
      projectStartDate: input.projectStartDate,
      asOfDate: input.asOfDate,
      estimatedOpeningDate: end === null ? null : dayToIso(end),
      totalDurationDays: end === null ? null : end - projectStart,
      criticalPath,
      permits,
      blockedPermits,
      unresolvedDependencies,
      resubmissionProjection: null,
      warnings,
      assumptions: [...SCHEDULING_ASSUMPTIONS],
    };
  }
}
