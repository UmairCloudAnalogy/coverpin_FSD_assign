import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';
import { isIsoDate, isoToDay } from '../utils/calendar-date';

/** Validates a calendar date string in strict YYYY-MM-DD format (real dates only). */
export function IsCalendarDate(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'isCalendarDate',
      target: target.constructor,
      propertyName: propertyName as string,
      options: {
        message: `${String(propertyName)} must be a valid date in YYYY-MM-DD format`,
        ...options,
      },
      validator: { validate: (value: unknown) => typeof value === 'string' && isIsoDate(value) },
    });
}

/** Ensures this date is on or after another date property of the same object. */
export function IsOnOrAfter(property: string, options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'isOnOrAfter',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [property],
      options: { message: `${String(propertyName)} must be on or after ${property}`, ...options },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const other = (args.object as Record<string, unknown>)[args.constraints[0] as string];
          if (value === undefined || value === null) return true;
          if (typeof value !== 'string' || typeof other !== 'string') return true;
          if (!isIsoDate(value) || !isIsoDate(other)) return true; // format errors reported elsewhere
          return isoToDay(value) >= isoToDay(other);
        },
      },
    });
}
