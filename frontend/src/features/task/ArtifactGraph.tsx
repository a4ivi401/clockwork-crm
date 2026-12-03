import { Button, Input } from '@heroui/react';
import {
  Background,
  BackgroundVariant,
  Handle,
  MarkerType,
  Panel,
  Position,
  ReactFlow,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Maximize2, Minus, Plus, Trash2 } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import type { ArtifactGraph as Graph } from '../../api/hooks';
import { useArtifactActions } from '../../api/hooks';
import type { Artifact, ArtifactLink } from '../../api/types';
import { download } from '../../lib/download';
import { toastError } from '../../lib/errors';
import { fileSize, relativeTime } from '../../lib/format';
import { fileExt, KINDS } from './artifactKinds';
import { t } from '../../i18n';

type ArtifactNodeData = { artifact: Artifact; active: boolean; linkCount: number };
type ArtifactNode = Node<ArtifactNodeData, 'artifact'>;

const ArtifactNodeView = memo(function ArtifactNodeView({ data, selected }: NodeProps<ArtifactNode>) {
  const { artifact, active, linkCount } = data;
  const I = KINDS[artifact.kind].icon;
  const preview = artifact.content
    .split('\n')
    .filter((l) => !/^\s*(#|\||```|---)/.test(l)) // skip headings, tables, fences, rules
    .join(' ')
    .replace(/[*_`>[\]]|^\s*[-+]\s/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return (
    <div
      className={`group flex w-[220px] flex-col gap-1.5 rounded-xl border bg-card px-3.5 py-3 transition-shadow ${
        active ? 'border-ink shadow-[0_0_0_3px_rgba(27,27,31,0.08)]' : selected ? 'border-ink-3' : 'border-line hover:border-ink-3'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!size-2.5 !border-[1.5px] !border-ink-3 !bg-card" />
      <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
        <I size={12} /> {KINDS[artifact.kind].label}
        {linkCount > 0 && <span className="ml-auto num">{t('{n} св.', { n: linkCount })}</span>}
      </div>
      <div className="line-clamp-2 text-[13px] leading-snug font-semibold">{artifact.title}</div>
      {artifact.file && (
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2">
          <span className="num shrink-0 rounded bg-wash px-1.5 py-px text-[10px] font-medium tracking-wide text-ink-2 uppercase">
            {fileExt(artifact.file.name) || t('файл')}
          </span>
          <span className="min-w-0 truncate">{artifact.file.name}</span>
          <span className="num ml-auto shrink-0 text-ink-3">{fileSize(artifact.file.size)}</span>
        </div>
      )}
      {preview && <div className="line-clamp-2 text-xs leading-snug text-ink-2">{preview}</div>}
      <div className="text-[11px] text-ink-3">{t('изм. {when}', { when: relativeTime(artifact.updatedAt) })}</div>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-3 !border-2 !border-card !bg-ink opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:!size-4 pointer-coarse:opacity-100"
      />
    </div>
  );
});

const nodeTypes = { artifact: ArtifactNodeView };

interface Props {
  taskId: string;
  graph: Graph;
  activeId: string | null;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onDelete: (a: Artifact) => void;
}

/** Frames 04/17: draggable artifact nodes, links dragged from the right handle, click a link to label/delete it. */
export function ArtifactGraph({ taskId, graph, activeId, onOpen, onCreate, onDelete }: Props) {
  const actions = useArtifactActions(taskId);
  const flow = useReactFlow();
  const [menu, setMenu] = useState<{ x: number; y: number; artifact: Artifact } | null>(null);
  const [edgeMenu, setEdgeMenu] = useState<{ x: number; y: number; link: ArtifactLink } | null>(null);

  const linkCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of graph.links) {
      m.set(l.sourceId, (m.get(l.sourceId) ?? 0) + 1);
      m.set(l.targetId, (m.get(l.targetId) ?? 0) + 1);
    }
    return m;
  }, [graph.links]);

  const [nodes, setNodes, onNodesChange] = useNodesState<ArtifactNode>([]);

  // Rebuild nodes from server data, keeping positions of nodes being dragged locally.
  useEffect(() => {
    setNodes((prev) => {
      const prevById = new Map(prev.map((n) => [n.id, n]));
      return graph.artifacts.map((a) => {
        const p = prevById.get(a.id);
        return {
          id: a.id,
          type: 'artifact' as const,
          position: p?.dragging ? p.position : { x: a.posX, y: a.posY },
          selected: p?.selected,
          data: { artifact: a, active: a.id === activeId, linkCount: linkCounts.get(a.id) ?? 0 },
        };
      });
    });
  }, [graph.artifacts, activeId, linkCounts, setNodes]);

  const edges = useMemo<Edge[]>(
    () =>
      graph.links.map((l) => ({
        id: l.id,
        source: l.sourceId,
        target: l.targetId,
        label: l.label || undefined,
        labelStyle: { fontSize: 11, fill: '#5F6068' },
        labelBgStyle: { fill: '#F7F6F3' },
        style: { stroke: activeId && (l.sourceId === activeId || l.targetId === activeId) ? '#1B1B1F' : '#B9B6AE', strokeWidth: 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#9A9BA2', width: 16, height: 16 },
        interactionWidth: 16,
      })),
    [graph.links, activeId],
  );

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    actions.link.mutate({ sourceId: c.source, targetId: c.target }, { onError: (e) => toastError(e, t('Не удалось связать')) });
  };

  const closeMenus = () => {
    setMenu(null);
    setEdgeMenu(null);
  };

  return (
    <div className="relative h-full w-full" onClick={closeMenus}>
      <ReactFlow<ArtifactNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onConnect={onConnect}
        onNodeClick={(_e, n) => onOpen(n.id)}
        onNodeDragStop={(_e, n) =>
          actions.update.mutate(
            { id: n.id, posX: Math.round(n.position.x), posY: Math.round(n.position.y) },
            { onError: (e) => toastError(e, t('Не удалось сохранить позицию')) },
          )
        }
        onNodeContextMenu={(e, n) => {
          e.preventDefault();
          setEdgeMenu(null);
          setMenu({ x: e.clientX, y: e.clientY, artifact: n.data.artifact });
        }}
        onEdgeClick={(e, edge) => {
          e.stopPropagation();
          const link = graph.links.find((l) => l.id === edge.id);
          if (link) {
            setMenu(null);
            setEdgeMenu({ x: e.clientX, y: e.clientY, link });
          }
        }}
        onPaneClick={closeMenus}
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
        minZoom={0.3}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        connectionLineStyle={{ stroke: '#1B1B1F', strokeWidth: 1.5, strokeDasharray: '4 3' }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#DAD7CF" />
        <Panel position="top-left">
          <Button size="sm" variant="secondary" onPress={onCreate}>
            <Plus size={14} /> {t('Артефакт')}
          </Button>
        </Panel>
        <Panel position="bottom-left" className="flex items-center overflow-hidden rounded-lg border border-line bg-card">
          <ZoomButton label={t('Уменьшить')} onClick={() => void flow.zoomOut()}><Minus size={14} /></ZoomButton>
          <ZoomButton label={t('Увеличить')} onClick={() => void flow.zoomIn()}><Plus size={14} /></ZoomButton>
          <ZoomButton label={t('Показать всё')} onClick={() => void flow.fitView({ padding: 0.3, maxZoom: 1, duration: 200 })}>
            <Maximize2 size={13} />
          </ZoomButton>
        </Panel>
        <Panel position="bottom-right" className="text-[11px] text-ink-3 max-md:hidden">
          {t('Потяните от точки справа у узла, чтобы связать')}
        </Panel>
      </ReactFlow>

      {menu && (
        <FloatingMenu x={menu.x} y={menu.y}>
          <MenuItem onClick={() => (onOpen(menu.artifact.id), closeMenus())}>{t('Открыть')}</MenuItem>
          <MenuItem onClick={() => (download(`/api/artifacts/${menu.artifact.id}/download`), closeMenus())}>{t('Скачать .md')}</MenuItem>
          <div className="my-1 h-px bg-line" />
          <MenuItem danger onClick={() => (onDelete(menu.artifact), closeMenus())}>{t('Удалить')}</MenuItem>
        </FloatingMenu>
      )}
      {edgeMenu && (
        <FloatingMenu x={edgeMenu.x} y={edgeMenu.y}>
          <EdgeLabelEditor
            link={edgeMenu.link}
            onSave={(label) =>
              actions.link.mutate(
                { sourceId: edgeMenu.link.sourceId, targetId: edgeMenu.link.targetId, label },
                { onError: (e) => toastError(e), onSuccess: closeMenus },
              )
            }
          />
          <div className="my-1 h-px bg-line" />
          <MenuItem danger onClick={() => (actions.unlink.mutate(edgeMenu.link.id, { onError: (e) => toastError(e) }), closeMenus())}>
            <Trash2 size={13} /> {t('Удалить связь')}
          </MenuItem>
        </FloatingMenu>
      )}
    </div>
  );
}

function EdgeLabelEditor({ link, onSave }: { link: ArtifactLink; onSave: (label: string) => void }) {
  const [v, setV] = useState(link.label);
  return (
    <div className="flex flex-col gap-1 px-2 pt-1.5 pb-1" onClick={(e) => e.stopPropagation()}>
      <span className="text-[11px] text-ink-3">{t('Подпись связи')}</span>
      <Input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onSave(v.trim())}
        placeholder={t('например, «основано на»')}
        maxLength={200}
        className="h-8 text-[13px]"
      />
    </div>
  );
}

function FloatingMenu({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return (
    <div
      role="menu"
      onClick={(e) => e.stopPropagation()}
      className="fixed z-50 flex min-w-48 flex-col rounded-xl border border-line bg-card p-1 shadow-[0_12px_32px_rgba(27,27,31,0.12)]"
      style={{ left: Math.max(8, Math.min(x, window.innerWidth - 220)), top: Math.max(8, Math.min(y, window.innerHeight - 180)) }}
    >
      {children}
    </div>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-lg px-2.5 py-2.5 text-left text-[13px] hover:bg-wash md:py-1.5 ${danger ? 'text-timer' : ''}`}
    >
      {children}
    </button>
  );
}

function ZoomButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-10 items-center justify-center text-ink-2 hover:bg-wash hover:text-ink md:size-8">
      {children}
    </button>
  );
}
