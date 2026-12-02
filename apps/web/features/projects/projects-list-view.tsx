'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, PlusCircle, Search } from 'lucide-react';
import { useProjects } from '@/hooks/use-projects';
import { useCities } from '@/hooks/use-reference-data';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/states';
import { ProjectsTable } from './projects-table';
import { useCan } from '@/features/auth/auth-provider';

const PAGE_SIZE = 10;

export function ProjectsListView() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [cityId, setCityId] = useState<string>('all');
  const [page, setPage] = useState(1);
  const cities = useCities();
  const canCreate = useCan('project:create');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, error, refetch, isFetching } = useProjects({
    page,
    pageSize: PAGE_SIZE,
    search: debounced || undefined,
    cityId: cityId === 'all' ? undefined : cityId,
  });

  return (
    <>
      <PageHeader
        title="Store projects"
        description="All new store projects with permit progress and dependency-aware opening estimates."
        actions={
          canCreate ? (
            <Button asChild>
              <Link href="/projects/new">
                <PlusCircle /> New store project
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden
          />
          <Input
            placeholder="Search by project name"
            aria-label="Search projects"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={cityId}
          onValueChange={(v) => {
            setCityId(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="sm:w-48" aria-label="Filter by city">
            <SelectValue placeholder="All cities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All cities</SelectItem>
            {cities.data?.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} title="Could not load projects" />
      ) : isLoading || !data ? (
        <Skeleton className="h-80" />
      ) : data.data.length === 0 ? (
        <EmptyState
          title={debounced || cityId !== 'all' ? 'No matching projects' : 'No store projects yet'}
          description={
            debounced || cityId !== 'all'
              ? 'Try a different search or city.'
              : 'Create your first project to generate a permit checklist.'
          }
        />
      ) : (
        <Card className={isFetching ? 'opacity-70 transition-opacity' : undefined}>
          <ProjectsTable projects={data.data} />
          {data.meta && data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Page {data.meta.page} of {data.meta.totalPages} · {data.meta.total} projects
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft /> Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= data.meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
