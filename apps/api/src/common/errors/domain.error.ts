/**
 * Base class for business/domain errors. Domain code (rules engine, DAG,
 * scheduler) is framework-agnostic; the global exception filter maps these
 * to HTTP responses using `httpStatus` and `code`.
 */
export abstract class DomainError extends Error {
  abstract readonly code: string;
  abstract readonly httpStatus: number;

  constructor(
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Invalid rule / dependency configuration stored in the database. */
export class RuleConfigurationError extends DomainError {
  readonly code: string = 'RULE_CONFIGURATION_ERROR';
  readonly httpStatus = 422;
}

/** A condition tree failed structural validation. */
export class InvalidConditionError extends RuleConfigurationError {
  override readonly code = 'INVALID_CONDITION';
}

export class DependencyCycleError extends RuleConfigurationError {
  override readonly code = 'DEPENDENCY_CYCLE';
  constructor(public readonly cycle: string[]) {
    super(`Circular permit dependency detected: ${cycle.join(' -> ')}`, { cycle });
  }
}

export class MissingPrerequisiteError extends RuleConfigurationError {
  override readonly code = 'MISSING_PREREQUISITE';
  constructor(public readonly missing: Array<{ permit: string; prerequisite: string }>) {
    super(
      `Unresolvable prerequisites: ${missing
        .map((m) => `${m.permit} requires ${m.prerequisite}, which is not part of this checklist`)
        .join('; ')}`,
      { missing },
    );
  }
}

export class EntityNotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';
  readonly httpStatus = 404;
  constructor(entity: string, id: string) {
    super(`${entity} '${id}' was not found`, { entity, id });
  }
}

export class BusinessRuleViolationError extends DomainError {
  readonly code: string;
  readonly httpStatus = 409;
  constructor(code: string, message: string, details?: unknown) {
    super(message, details);
    this.code = code;
  }
}

export class DomainValidationError extends DomainError {
  readonly code = 'VALIDATION_ERROR';
  readonly httpStatus = 400;
}
