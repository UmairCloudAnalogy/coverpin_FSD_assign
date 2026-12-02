'use client';
import { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import type { RuleDto } from '@coverpin/shared';
import { useCities, useRules } from '@/hooks/use-reference-data';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ErrorState } from '@/components/states';
import { describeCondition } from './describe-condition';

export function RulesView() {
  const cities = useCities();
  const [city, setCity] = useState<string>('all');
  const rules = useRules(city === 'all' ? undefined : city);

  const sorted = useMemo(
    () =>
      [...(rules.data ?? [])].sort(
        (a: RuleDto, b: RuleDto) =>
          a.permit.name.localeCompare(b.permit.name) ||
          (a.city?.name ?? '').localeCompare(b.city?.name ?? ''),
      ),
    [rules.data],
  );

  return (
    <>
      <PageHeader
        title="Permit rules"
        description="Active, versioned rules stored in PostgreSQL. The rules engine evaluates these against each store profile."
        actions={
          <Select value={city} onValueChange={setCity}>
            <SelectTrigger className="w-48" aria-label="Filter rules by city">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All cities</SelectItem>
              {cities.data?.map((c) => (
                <SelectItem key={c.id} value={c.code}>
                  Applies in {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      <Alert variant="info" className="mb-4">
        <Info className="h-4 w-4" />
        <AlertDescription>
          Sample, illustrative rules - not verified legal requirements. A city-specific rule
          overrides the shared rule for the same permit. New rule versions can be published via{' '}
          <code className="text-xs">POST /api/v1/rules</code>; existing projects keep their
          snapshot.
        </AlertDescription>
      </Alert>
      {rules.error ? (
        <ErrorState error={rules.error} onRetry={() => rules.refetch()} />
      ) : rules.isLoading ? (
        <Skeleton className="h-96" />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Permit</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead className="min-w-[240px]">Applies when</TableHead>
                <TableHead>Lead time</TableHead>
                <TableHead>Prerequisites</TableHead>
                <TableHead>Version</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.permit.name}</TableCell>
                  <TableCell>
                    {r.city ? (
                      <Badge variant="secondary">{r.city.name}</Badge>
                    ) : (
                      <Badge variant="outline">Shared</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{describeCondition(r.conditions)}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {r.leadTimeDays} days
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.prerequisites.join(', ') || '—'}
                  </TableCell>
                  <TableCell className="tabular-nums">v{r.ruleVersion}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
