import { useCallback, useMemo, useState } from 'react';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { SlidersHorizontal } from 'lucide-react';
import { EditorView } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { foldGutter, foldKeymap } from '@codemirror/language';
import { baseExtensions } from '../lib/editor';
import { useStore } from '../store';
import { DOCUMENTS_PER_PAGE } from '../collection-query';
import { Button } from './ui/button';
import { ButtonGroup } from './ui/button-group';
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover';
import { DocumentTable } from './DocumentTable';
import { DeleteResultsDialog } from './DeleteResultsDialog';
import { UpdateManyDialog } from './UpdateManyDialog';
import { Loader } from './Loader';

export type ResultViewMode = 'table' | 'json';

interface ResultsPanelProps {
  viewMode: ResultViewMode;
  onViewModeChange: (mode: ResultViewMode) => void;
  onRowClick: (doc: Record<string, unknown>) => void;
}

function ProjectionPopover() {
  const projection = useStore((s) => s.projection);
  const queryMode = useStore((s) => s.queryMode);
  const applyProjection = useStore((s) => s.applyProjection);
  const clearProjection = useStore((s) => s.clearProjection);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('{}');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const active = projection !== null;
  const paused = active && queryMode === 'aggregate';

  const handleOpenChange = (nextOpen: boolean): void => {
    setOpen(nextOpen);
    if (nextOpen) {
      setDraft(projection ? JSON.stringify(projection, null, 2) : '{}');
      setError(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button
            aria-label="Projection options"
            title={paused ? 'Projection paused' : active ? 'Projection active' : 'Projection options'}
            className={`relative inline-flex rounded p-1 hover:bg-muted ${active ? 'text-primary' : 'text-muted-foreground'}`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {active && <span className="absolute right-0 top-0 h-1.5 w-1.5 rounded-full bg-primary" />}
          </button>
        }
      />
      <PopoverContent className="w-96" align="start">
        <div className="mb-2 text-xs font-medium text-muted-foreground">
          {paused ? 'Projection paused in Aggregate mode' : active ? 'Projection active' : 'No projection'}
        </div>
        <textarea
          aria-label="Projection JSON5"
          className="h-36 w-full resize-y rounded border bg-background p-2 font-mono text-xs outline-hidden focus:ring-1 focus:ring-ring"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        {error && <div className="mt-2 text-xs text-destructive">{error}</div>}
        <div className="mt-3 flex justify-end gap-2">
          <Button
            aria-label="Clear projection"
            variant="outline"
            size="sm"
            disabled={!active || submitting}
            onClick={async () => {
              setSubmitting(true);
              const nextError = await clearProjection();
              setSubmitting(false);
              if (nextError) {
                setError(nextError);
                return;
              }
              setOpen(false);
            }}
          >
            Clear
          </Button>
          <Button
            aria-label="Apply projection"
            size="sm"
            disabled={queryMode === 'aggregate' || submitting}
            onClick={async () => {
              setSubmitting(true);
              const nextError = await applyProjection(draft);
              setSubmitting(false);
              if (nextError) {
                setError(nextError);
                return;
              }
              setOpen(false);
            }}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const jsonResultsTheme = EditorView.theme({
  '&': { height: '100%' },
  '.cm-scroller': { overflow: 'auto' },
  '.cm-foldGutter .cm-gutterElement': {
    fontSize: '1.2em',
    lineHeight: '1.2',
    padding: '0 2px',
  },
});

function JsonResults({ docs }: { docs: unknown[] }) {
  const json = useMemo(() => JSON.stringify(docs, null, 2), [docs]);

  // Keyed on the JSON text so unrelated re-renders (e.g. typing a page number) keep scroll and selection
  const editorRefCallback = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const view = new EditorView({
        state: EditorState.create({
          doc: json,
          extensions: [
            ...baseExtensions({ extraKeymaps: foldKeymap }),
            jsonResultsTheme,
            foldGutter(),
            // Not EditorView.editable(false): the content must stay focusable for scoped Ctrl/Cmd+A and search
            EditorState.readOnly.of(true),
            EditorView.contentAttributes.of({ 'aria-label': 'JSON results' }),
          ],
        }),
        parent: node,
      });
      return () => view.destroy();
    },
    [json]
  );

  return <div ref={editorRefCallback} className="flex-1 min-h-0" />;
}

export function ResultsPanel({ viewMode, onViewModeChange, onRowClick }: ResultsPanelProps) {
  const acceptedResults = useStore((s) => s.acceptedResults);
  const appliedQuery = acceptedResults?.appliedQuery;
  const docs = acceptedResults?.docs ?? [];
  const totalCount = acceptedResults?.totalCount ?? 0;
  const skip = appliedQuery?.queryMode === 'filter' ? appliedQuery.skip : 0;
  const limit = DOCUMENTS_PER_PAGE;
  const canPage = appliedQuery?.queryMode === 'filter';
  const loading = useStore((s) => s.loading);
  const error = useStore((s) => s.error);
  const fetchPage = useStore((s) => s.fetchPage);
  const currentPage = Math.floor(skip / limit) + 1;
  const totalPages = canPage ? Math.max(1, Math.ceil(totalCount / limit)) : 1;
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [lastCurrentPage, setLastCurrentPage] = useState(currentPage);

  if (currentPage !== lastCurrentPage) {
    setLastCurrentPage(currentPage);
    setPageInput(String(currentPage));
  }

  return (
    <section aria-label="Results" className="flex flex-1 min-h-0 flex-col">
      <div role="group" aria-label="Result actions" className="flex items-center gap-3 border-y px-2 py-2">
        <ToggleGroup
          value={[viewMode]}
          // Clicking the pressed toggle empties the value; a view must always be selected
          onValueChange={(value: ResultViewMode[]) => value[0] && onViewModeChange(value[0])}
          render={<ButtonGroup aria-label="Result view" />}
        >
          <Toggle value="table" render={<Button size="sm" variant={viewMode === 'table' ? 'default' : 'outline'} />}>
            Table
          </Toggle>
          <Toggle value="json" render={<Button size="sm" variant={viewMode === 'json' ? 'default' : 'outline'} />}>
            JSON
          </Toggle>
        </ToggleGroup>
        <ProjectionPopover />
        <div className="flex-1" />
        <ButtonGroup aria-label="Bulk actions">
          <DeleteResultsDialog />
          <UpdateManyDialog />
        </ButtonGroup>
      </div>
      {!loading && error && (
        <div role="alert" className="px-4 py-2 text-sm text-destructive">
          {error}
        </div>
      )}
      {loading ? (
        <Loader className="flex-1" />
      ) : viewMode === 'table' ? (
        <DocumentTable onRowClick={onRowClick} />
      ) : (
        <JsonResults docs={docs} />
      )}
      <div className="flex items-center justify-between gap-4 border-t px-4 py-2">
        <nav aria-label="Pagination" className="flex items-center gap-4">
          <Button
            variant="outline"
            size="sm"
            disabled={!canPage || loading || skip === 0}
            onClick={() => fetchPage(Math.max(0, skip - limit))}
          >
            Previous
          </Button>
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            Page
            <input
              type="number"
              aria-label="Page"
              disabled={!canPage || loading}
              className="w-14 h-7 px-1.5 text-center text-sm border rounded bg-background"
              value={pageInput}
              min={1}
              max={totalPages}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const page = Math.max(1, Math.min(totalPages, Math.floor(Number(pageInput)) || 1));
                setPageInput(String(currentPage));
                if (canPage && !loading && page !== currentPage) void fetchPage((page - 1) * limit);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
            of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!canPage || loading || skip + limit >= totalCount}
            onClick={() => fetchPage(skip + limit)}
          >
            Next
          </Button>
        </nav>
        <span className="text-sm text-muted-foreground">
          {totalCount.toLocaleString()} {totalCount === 1 ? 'document' : 'documents'}
        </span>
      </div>
    </section>
  );
}
