'use client';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import type { StoreProfile } from '@coverpin/shared';
import { useCities } from '@/hooks/use-reference-data';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ApiError } from '@/services/api-client';
import type { ProjectInput } from '@/services/coverpin.service';
import {
  projectFormSchema,
  storeProfileFieldsSchema,
  type ProjectFormValues,
} from './project-form-schema';
import { ChecklistPreview } from './checklist-preview';

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}

const TOGGLES = [
  { name: 'servesFood', label: 'Serves food', hint: 'Prepares or serves food on premises' },
  { name: 'servesAlcohol', label: 'Serves alcohol', hint: 'Requires excise licensing' },
  { name: 'hasSignage', label: 'Has signage', hint: 'External or illuminated signage' },
] as const;

export function ProjectForm({
  defaultValues,
  submitLabel,
  onSubmit,
  isSubmitting,
  submitError,
}: {
  defaultValues: ProjectFormValues;
  submitLabel: string;
  onSubmit: (input: ProjectInput) => void;
  isSubmitting: boolean;
  submitError: unknown;
}) {
  const cities = useCities();
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues,
    mode: 'onTouched',
  });
  const { register, control, handleSubmit, formState } = form;
  const errors = formState.errors;

  // Debounced, validated profile for the live checklist preview.
  const watched = useWatch({ control });
  const [previewProfile, setPreviewProfile] = useState<StoreProfile | null>(null);
  const cityCode = useMemo(
    () => cities.data?.find((c) => c.id === watched.cityId)?.code,
    [cities.data, watched.cityId],
  );
  useEffect(() => {
    const t = setTimeout(() => {
      const parsed = storeProfileFieldsSchema.safeParse(watched);
      setPreviewProfile(
        parsed.success && cityCode
          ? {
              city: cityCode,
              areaSqFt: parsed.data.areaSqFt,
              seatingCapacity: parsed.data.seatingCapacity,
              servesFood: parsed.data.servesFood,
              servesAlcohol: parsed.data.servesAlcohol,
              hasSignage: parsed.data.hasSignage,
            }
          : null,
      );
    }, 350);
    return () => clearTimeout(t);
  }, [watched, cityCode]);

  const submit = handleSubmit((v) =>
    onSubmit({
      ...v,
      projectName: v.projectName.trim(),
      plannedOpeningDate: v.plannedOpeningDate ? v.plannedOpeningDate : null,
    }),
  );

  const apiMessages =
    submitError instanceof ApiError
      ? submitError.messages
      : submitError
        ? ['Unexpected error']
        : [];

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <form
        onSubmit={submit}
        noValidate
        className="space-y-6 lg:col-span-3"
        aria-label="Store project form"
      >
        {apiMessages.length > 0 && (
          <Alert variant="destructive">
            <AlertTitle>Could not save the project</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {apiMessages.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Project</CardTitle>
            <CardDescription>Basic details and timeline.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="projectName">Project name</Label>
              <Input
                id="projectName"
                placeholder="e.g. Connaught Place Reserve"
                aria-invalid={!!errors.projectName}
                aria-describedby="projectName-error"
                {...register('projectName')}
              />
              <FieldError id="projectName-error" message={errors.projectName?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cityId">City</Label>
              <Controller
                control={control}
                name="cityId"
                render={({ field }) => (
                  <Select
                    value={field.value || undefined}
                    onValueChange={field.onChange}
                    disabled={cities.isLoading}
                  >
                    <SelectTrigger
                      id="cityId"
                      aria-invalid={!!errors.cityId}
                      aria-describedby="cityId-error"
                      onBlur={field.onBlur}
                    >
                      <SelectValue
                        placeholder={cities.isLoading ? 'Loading cities…' : 'Select a city'}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {cities.data?.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}, {c.state}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError
                id="cityId-error"
                message={
                  errors.cityId?.message ?? (cities.error ? 'Could not load cities' : undefined)
                }
              />
            </div>
            <div className="hidden sm:block" />
            <div className="space-y-2">
              <Label htmlFor="projectStartDate">Planned project start date</Label>
              <Input
                id="projectStartDate"
                type="date"
                aria-invalid={!!errors.projectStartDate}
                aria-describedby="projectStartDate-error"
                {...register('projectStartDate')}
              />
              <FieldError id="projectStartDate-error" message={errors.projectStartDate?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plannedOpeningDate">
                Target opening date{' '}
                <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="plannedOpeningDate"
                type="date"
                aria-invalid={!!errors.plannedOpeningDate}
                aria-describedby="plannedOpeningDate-error"
                {...register('plannedOpeningDate')}
              />
              <FieldError
                id="plannedOpeningDate-error"
                message={errors.plannedOpeningDate?.message}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Store profile</CardTitle>
            <CardDescription>
              These attributes drive which permits the rules engine requires.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="areaSqFt">Store area (sq ft)</Label>
              <Input
                id="areaSqFt"
                type="number"
                inputMode="numeric"
                min={50}
                aria-invalid={!!errors.areaSqFt}
                aria-describedby="areaSqFt-error"
                {...register('areaSqFt', { valueAsNumber: true })}
              />
              <FieldError id="areaSqFt-error" message={errors.areaSqFt?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="seatingCapacity">Seating capacity</Label>
              <Input
                id="seatingCapacity"
                type="number"
                inputMode="numeric"
                min={0}
                aria-invalid={!!errors.seatingCapacity}
                aria-describedby="seatingCapacity-error"
                {...register('seatingCapacity', { valueAsNumber: true })}
              />
              <FieldError id="seatingCapacity-error" message={errors.seatingCapacity?.message} />
            </div>
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
              {TOGGLES.map((t) => (
                <Controller
                  key={t.name}
                  control={control}
                  name={t.name}
                  render={({ field }) => (
                    <label
                      htmlFor={t.name}
                      className="flex cursor-pointer items-start justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-muted/40"
                    >
                      <span>
                        <span className="block text-sm font-medium">{t.label}</span>
                        <span className="block text-xs text-muted-foreground">{t.hint}</span>
                      </span>
                      <Switch
                        id={t.name}
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        aria-label={t.label}
                      />
                    </label>
                  )}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            {submitLabel}
          </Button>
        </div>
      </form>

      <div className="lg:col-span-2">
        <div className="lg:sticky lg:top-6">
          <ChecklistPreview profile={previewProfile} />
        </div>
      </div>
    </div>
  );
}
