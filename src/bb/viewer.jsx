import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useCallback,
  memo,
  createContext,
  useContext,
} from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Handle,
  Position,
  MiniMap,
  useReactFlow,
  useViewport,
  useStore,
  getBezierPath,
} from '@xyflow/react';
import { marked } from 'marked';
import { sourceLink } from '../links.js';
import { DirectionSwitch, SemanticZoomSwitch, useVertical } from '../direction.jsx';
import { CardMeta, CardFooter } from '../card.jsx';
import { cardTone, sourceCount } from '../../core/card-data.mjs';
import { screenAxes } from '../orientation.js';
import { summarizeGit, GitBindings } from './git.jsx';
import { Badge, Header, Review, FileSources, SelectField, flagLabel } from './reader.jsx';
const filterTitle = (m, k) =>
  k === 'me' && m.format === 'notes' && m.stateLists.me.some(n => n.needs && n.needs !== 'You')
    ? 'Needs a reply' : modes[k].title;
import {
  Route,
  Map as MapIcon,
  Layers,
  Search,
  Maximize2,
  Minimize2,
  Plus,
  Minus,
  Scan,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  ArrowRight,
  Check,
  Pause,
  CircleHelp,
  Clock3,
  Lightbulb,
  FileText,
  SquareCheckBig,
  UserRound,
  Target,
  GitMerge,
  SlidersHorizontal,
  Bitcoin,
  BrainCircuit,
  Clapperboard,
  Eye,
  ArrowUpLeft,
  ArrowDownRight,
  LayoutGrid,
  X,
  ScanSearch,
  ChevronDown,
  MessageSquare,
  BookOpenText,
  Compass,
  MousePointerClick,
  CalendarDays,
  CircleDot,
  FolderKanban,
} from 'lucide-react';
import {
  W,
  H,
  DX,
  DY,
  modes,
  kinds,
  norm,
  labelOf,
  lineage,
  compile,
  boundsFor,
  viewportFor as fitGrid,
  initialRoute,
  projectViewport,
  ZMIN,
  ZMAX,
} from '../../integrations/bb/skills/meatmap/scripts/core/model.mjs';

const symbols = {
  personal: FolderKanban,
  btc: Bitcoin,
  ai: BrainCircuit,
  blog: Clapperboard,
  goal: Target,
  result: FileText,
  decision: GitMerge,
  task: SquareCheckBig,
  question: CircleHelp,
  idea: Lightbulb,
  me: UserRound,
  them: Clock3,
  active: CircleDot,
  cancel: Minus,
  done: Check,
  pause: Pause,
};
const Icon = ({ name, ...p }) => {
  const Glyph = symbols[name] || Layers;
  return <Glyph {...p} />;
};
const pos = { r: Position.Right, l: Position.Left, b: Position.Bottom, t: Position.Top };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const cx = (...args) => args.filter(Boolean).join(' ');
const usesProjectCanvas = (model) => model.format === 'notes' || model.flow === 'lr';
const motion = () =>
  document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280;
const count = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
const totals = (m) => count(m.nodes.length, 'node') + ' · ' + count(m.edges.length, 'link');
const Context = createContext(null);
const useMap = () => useContext(Context);
const horizontalAxes = screenAxes(false, W, H, DX, DY);
const verticalAxes = screenAxes(true, W, H, DX, DY);
const Btn = ({ title, children, className, ...p }) => (
  <button type="button" className={cx('btn', className)} title={title} aria-label={title} {...p}>
    {children}
  </button>
);
const ports = Object.keys(pos).flatMap((p) =>
  ['source', 'target'].map((kind) => (
    <Handle key={kind + p} id={kind[0] + p} type={kind} position={pos[p]} isConnectable={false} />
  )),
);
function Stamp({ n, compact = false }) {
  return (
    <span className={'stamp c-' + n.state}>
      <Icon name={n.state} size={compact ? 12 : 14} strokeWidth={2.2} />
      {labelOf(n)}
    </span>
  );
}
const Card = memo(({ data }) => {
  const { n, accent, dim, near, group, counts } = data;
  const { openNode } = useMap();
  return (
    <>
      {ports}
      {n.file && <Badge n={n} />}
      <div
        className={cx(
          'sheet mapCard',
          'c-' + n.state,
          n.file && 'check-' + n.freshness,
          n.root && 'hub',
          accent && 'chosen',
          dim && 'dim',
          near && 'near',
        )}
        data-card={n.id}
        data-tone={cardTone(n.state, n.file && flagLabel(n))}
      >
        <CardMeta
          kind={n.kind}
          label={kinds[n.kind]}
          number={n.track ? '№' + n.track : n.tag}
          state={n.state}
          status={labelOf(n)}
          custom={!!n.label}
          icon={n.root && Object.hasOwn(symbols, group.icon) && symbols[group.icon]}
        />
        <div className="cardTitle">{n.title}</div>
        <CardFooter counts={counts} onOpen={key => openNode(n.id, false, key)} />
        <div className="tinyIcon">
          <Icon name={n.root ? group.icon : n.kind} size={60} strokeWidth={2} />
        </div>
      </div>
    </>
  );
});
// Rounded corners on authored routes. Coordinates are expressed in the same grid as the nodes.
function routed(pts) {
  let d = 'M ' + pts[0].join(' ');
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i],
      a = pts[i - 1],
      b = pts[i + 1];
    const lenA = Math.hypot(a[0] - x, a[1] - y),
      lenB = Math.hypot(b[0] - x, b[1] - y);
    if (lenA < 0.01 || lenB < 0.01) continue;
    const r = Math.min(19, lenA / 2, lenB / 2);
    const toward = (p, l) => [x + ((p[0] - x) * r) / l, y + ((p[1] - y) * r) / l].join(' ');
    d += ' L ' + toward(a, lenA) + ' Q ' + x + ' ' + y + ' ' + toward(b, lenB);
  }
  return d + ' L ' + pts[pts.length - 1].join(' ');
}
const Link = memo((p) => {
  const {
    sourceX: sx,
    sourceY: sy,
    targetX: tx,
    targetY: ty,
    data: { e, lit, muted, axes },
  } = p;
  const [curve, mx, my] = getBezierPath({ ...p, curvature: 0.33 });
  const d = e.via ? routed([[sx, sy], ...e.via.map(([x, y]) => axes.point(x, y)), [tx, ty]]) : curve;
  const angle = { left: 0, right: 180, top: 90, bottom: 270 }[p.targetPosition];
  const wide = (e.caption?.length || 0) * 6.8 + 15;
  const col = e.tone || 'active';
  return (
    <g
      className={cx(
        'conn',
        'c-' + col,
        lit && 'lit',
        muted && 'muted',
        (e.dash || e.undirected) && 'dash',
        e.tone && 'tinted',
        e.context && 'contextLine',
        e.distant && 'outsideTopic',
      )}
    >
      <title>{e.action}</title>
      <path d={d} fill="none" className="wire" />
      {!e.undirected && (
        <>
          <circle cx={sx} cy={sy} r={3.5} className="socket" />
          <g transform={'translate(' + tx + ',' + ty + ') rotate(' + angle + ')'}>
            <path d="M-9,-4.2 L-1,0 L-9,4.2" fill="none" className="tip" />
          </g>
        </>
      )}
      {!!e.caption && (
        <g className="wireLabel" transform={'translate(' + mx + ',' + my + ')'}>
          <rect x={-wide / 2} y="-10" width={wide} height="20" rx="6" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central">
            {e.caption}
          </text>
        </g>
      )}
    </g>
  );
});
const NODE_TYPES = { card: Card },
  EDGE_TYPES = { connection: Link };
const miniColor = (node) => 'var(--s-' + node.data.n.state + ')';
const FlowData = (model, focus, matched, route, axes) => {
  const { adjacent, byGroup } = model,
    around = new Set((adjacent.get(focus) || []).map((r) => r.peer.id));
  const nodes = model.nodes.map((n) => {
    const [x, y] = axes.point(n.x, n.y),
      isPicked = n.id === focus,
      isNear = around.has(n.id);
    const dim = focus ? !isPicked && !isNear : matched && !matched.has(n.id);
    const accent = isPicked || (!focus && matched?.has(n.id));
    const links = adjacent.get(n.id);
    const outgoing = links.filter(e => e.out).length;
    const counts = { sources: sourceCount(n, model.edition), outgoing, incoming: links.length - outgoing };
    return {
      id: n.id,
      type: 'card',
      position: { x: x - W / 2, y: y - H / 2 },
      width: W,
      height: H,
      data: { n, dim, accent, near: isNear, counts, group: byGroup.get(n.group) },
      zIndex: isPicked ? 4 : isNear ? 3 : 1,
      draggable: false,
      connectable: false,
      deletable: false,
      selectable: false,
      ariaLabel: n.title + ' · ' + labelOf(n),
      ariaRole: 'button',
      domAttributes: { tabIndex: 0, 'data-focus': !!accent },
    };
  });
  const edges = model.edges.map((e, i) => {
    const [out, inp] = axes.vertical ? 'bt' : 'rl';
    return {
      id: 'e' + i,
      type: 'connection',
      // Draw cyclic references in rank order without changing their meaning.
      source: e.undirected ? e.to : e.from,
      target: e.undirected ? e.from : e.to,
      sourceHandle: 's' + out,
      targetHandle: 't' + inp,
      data: {
        axes,
        e:
          model.groups.length > 1 &&
          model.format === 'notes' &&
          route !== 'all' &&
          model.lookup.get(e.from).group !== model.lookup.get(e.to).group
            ? { ...e, distant: true }
            : e,
        lit: !!focus && (e.from === focus || e.to === focus),
        muted: focus
          ? e.from !== focus && e.to !== focus
          : matched && !matched.has(e.from) && !matched.has(e.to),
      },
      selectable: false,
      deletable: false,
    };
  });
  return { nodes, edges };
};
function Overview() {
  const { model, navigate, mode, chosen, axes } = useMap();
  const { x, y, zoom } = useViewport();
  const w = useStore((s) => s.width);
  // Projects already have a topic bar. Floating labels obscure nodes and
  // intercept clicks at precisely the scale where readers compare branches.
  if (usesProjectCanvas(model) || zoom >= 0.29 || mode || chosen) return null;
  return (
    <div className="overview">
      {model.groups.map((g) => {
        const [a, b] = axes.point(...g.at);
        return (
          <button
            aria-label={'Go to topic “' + g.title + '”'}
            key={g.id}
            data-jump={g.id}
            style={{ left: x + a * zoom, top: y + b * zoom }}
            className={cx('atlas', (w < 875 || zoom < 0.169) && 'smallAtlas')}
            onClick={() => navigate(g.id)}
          >
            <Icon name={g.icon} size={20} />
            <span>
              <b>{model.topicLayout && w < 555 ? g.tab : g.title}</b>
              <small>{g.hint}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        );
      })}
    </div>
  );
}
function ZoomGuide() {
  const { zoom } = useViewport();
  return <span aria-live="off">{Math.round(zoom * 100)}%</span>;
}
function Dot({ state }) {
  return <span className={'dot c-' + state} />;
}
function Markdown({ text }) {
  const blocks = useMemo(() => marked.lexer(text), [text]);
  function parse(tokens) {
    return tokens.map((t, i) => {
      const inner = t.tokens ? parse(t.tokens) : t.text;
      switch (t.type) {
        case 'space':
          return null;
        case 'heading':
          return <h4 key={i}>{inner}</h4>;
        case 'strong':
          return <strong key={i}>{inner}</strong>;
        case 'em':
          return <em key={i}>{inner}</em>;
        case 'paragraph':
          return <p key={i}>{inner}</p>;
        case 'br':
          return <br key={i} />;
        case 'blockquote':
          return <blockquote key={i}>{inner}</blockquote>;
        case 'code':
          return <pre key={i}>{t.text}</pre>;
        case 'link': {
          const href = sourceLink(t.href);
          return href ? (
            <a
              key={i}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              href={href}
            >
              {inner}
            </a>
          ) : (
            <React.Fragment key={i}>{inner}</React.Fragment>
          );
        }
        case 'codespan':
          return <code key={i}>{t.text}</code>;
        case 'list': {
          const L = t.ordered ? 'ol' : 'ul';
          return (
            <L key={i}>
              {t.items.map((item, k) => (
                <li key={k}>{parse(item.tokens)}</li>
              ))}
            </L>
          );
        }
        default:
          return <React.Fragment key={i}>{inner || t.raw}</React.Fragment>;
      }
    });
  }
  return <div className="md">{parse(blocks)}</div>;
}

function Original({ n }) {
  const { model } = useMap();
  if (!n.quote) return null;
  const [k, s] = n.quoteAt.split(':');
  return (
    <div className="extract">
      <span className="kicker">
        <MessageSquare size={13} />
        From the conversation · {model.threads[k].title} · №{s}
      </span>
      <blockquote>
        <Markdown text={n.quote} />
      </blockquote>
    </div>
  );
}
function References({ list }) {
  const { model } = useMap();
  const [picked, setPicked] = useState(null);
  const field = useRef(null);
  useLayoutEffect(() => {
    if (field.current) {
      field.current.focus({ preventScroll: true });
      field.current.select();
    }
  }, [picked]);
  return (
    <div className="references">
      {list.map(({ thread, seq }, idx) => {
        const t = model.threads[thread];
        return (
          <section className="ref" key={idx}>
            <div className="refTitle">
              <span>{t.title}</span>
              <small>{t.host}</small>
            </div>
            <code className="threadID">{t.id}</code>
            <div className="refNumbers">
              {seq.map((num) => {
                const id = '@thread:' + t.id + '#msg=' + num;
                return (
                  <button
                    key={num}
                    title={id}
                    onClick={() => setPicked(picked === id ? null : id)}
                    aria-pressed={picked === id}
                    className="msg"
                  >
                    №{num}
                  </button>
                );
              })}
            </div>
            {picked?.startsWith('@thread:' + t.id + '#') && seq.some((num) => picked.endsWith('=' + num)) && (
              <input
                className="refField"
                aria-label="Message address BB"
                ref={field}
                readOnly
                value={picked}
                onClick={(e) => e.currentTarget.select()}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
function Sources({ n }) {
  const { model } = useMap();
  if (n.file) return <FileSources n={n} model={model} />;
  const remote = n.sources.some((s) => model.relay && model.threads[s.thread].host === model.relay.host);
  const relay = model.relay;
  return (
    <>
      <p className="sectionDesc">
        Select a number to copy a message address into BB. This link belongs to the specified server.
      </p>
      {remote && relay && (
        <>
          <h4 className="asideHeading">{relay.title}</h4>
          <p className="sectionDesc">{relay.description}</p>
          <References list={[relay]} />
        </>
      )}
      <h4 className="asideHeading">Messages for this node</h4>
      <References list={n.sources} />
      <Original n={n} />
    </>
  );
}
function Peer({ item }) {
  const { openNode, model } = useMap();
  const { peer, out, action } = item;
  const Dir = out ? ArrowDownRight : ArrowUpLeft;
  return (
    <button className="row peer" onClick={() => openNode(peer.id)} data-peer={peer.id}>
      <span className={cx('peerIcon', 'c-' + peer.state)}>
        <Dir size={17} />
      </span>
      <span>
        <span className="rowMeta">
          {model.byGroup.get(peer.group).tab} · {labelOf(peer)}
        </span>
        <b>{peer.title}</b>
        <small>{action}</small>
      </span>
      <ChevronRight size={15} />
    </button>
  );
}
function Links({ n, tab }) {
  const { model } = useMap();
  const items = model.adjacent.get(n.id);
  const incoming = tab === 'outgoing' ? [] : items.filter((i) => !i.out),
    outgoing = tab === 'incoming' ? [] : items.filter((i) => i.out);
  return (
    <>
      {incoming.length > 0 && (
        <>
          <h4 className="asideHeading">Incoming links</h4>
          {incoming.map((item, i) => (
            <Peer item={item} key={i} />
          ))}
        </>
      )}
      {outgoing.length > 0 && (
        <>
          <h4 className="asideHeading">Outgoing links</h4>
          {outgoing.map((item, i) => (
            <Peer item={item} key={i} />
          ))}
        </>
      )}
      {!items.length && <p className="sectionDesc">No related nodes yet.</p>}
      <p className="sectionDesc">
        Arrows show direction. Dashed lines indicate handoffs and links across topics.
      </p>
    </>
  );
}
function Detail({ n }) {
  const { model, tab, setTab, openNode, openMode, git, openGitNode } = useMap();
  const g = model.byGroup.get(n.group),
    links = model.adjacent.get(n.id);
  const remote = n.sources.some((s) => model.relay && model.threads[s.thread].host === model.relay.host);
  const size = sourceCount(n, model.edition);
  const showing = tab === 'incoming' || tab === 'outgoing' ? 'links' : tab;
  const family = n.file && links.some((i) => i.type === 'uses') ? lineage(model, n.id) : null;
  const tabs = [
    ['note', 'Note'],
    ['links', 'Links', links.length],
    ['sources', model.edition ? 'About snapshot' : 'Sources', model.edition ? undefined : size],
  ];
  return (
    <>
      <div className="paperHead">
        <div className="paperKind">
          <Icon name={n.kind} size={15} />
          {kinds[n.kind]}
          <span>·</span>
          {g.tab}
          {n.track ? ' · ' + n.track : ''}
        </div>
        <h2>{n.title}</h2>
        <div className="credit">
          <Stamp n={n} />
          <span>{n.by}</span>
        </div>
      </div>
      <div className="tabs" aria-label="Node details">
        {tabs.map(([k, t, total]) => (
          <button
            key={k}
            className={cx('tab', showing === k && 'on')}
            data-tab={k}
            aria-pressed={showing === k}
            onClick={() => setTab(k)}
          >
            {t}
            {total != null && <span>{total}</span>}
          </button>
        ))}
      </div>
      {family && tab !== 'sources' && (
        <button className="branch" data-chain={n.id} onClick={() => openMode('chain:' + n.id)}>
          <Route size={15} /> Full chain <span>{family.all.length}</span>
          <ArrowRight size={14} />
        </button>
      )}
      <div className="paperContent" key={n.id + tab} tabIndex={0}>
        {tab === 'note' && (
          <>
            {n.state === 'me' && n.soft && (
              <div className="softNote">
                <Dot state="me" /> Opening question · no deadline
              </div>
            )}
            <Review n={n} model={model} openNode={openNode} Markdown={Markdown} />
            {git && <GitBindings git={git} node={n} openNode={openGitNode} />}
            <Markdown text={n.note} />
            <Original n={n} />
            <div className="provenance">
              <FileText size={13} />
              {n.file || (remote ? model.relay.label : model.localNote || 'By message')}
              <span>· MD</span>
            </div>
            {links.length > 0 && (
              <>
                <h4 className="asideHeading">Nearby</h4>
                {links.map((item, i) => (
                  <Peer key={i} item={item} />
                ))}
              </>
            )}
            <button className="textBtn" onClick={() => setTab('sources')}>
              <MessageSquare size={14} />Sources
              <ArrowRight size={14} />
            </button>
          </>
        )}
        {showing === 'links' && <Links n={n} tab={tab} />}
        {tab === 'sources' && <Sources n={n} />}
      </div>
    </>
  );
}
function Result({ n }) {
  const { openNode, model } = useMap();
  return (
    <button className="row result" onClick={() => openNode(n.id)} data-result={n.id}>
      <Dot state={n.state} />
      <span>
        <span className="rowMeta">
          {model.byGroup.get(n.group).tab}
          {n.track ? ' · ' + n.track : ''} ·{' '}
          {n.file
            ? flagLabel(n) || (n.directed ? 'Reply · ' + (n.needs || 'You') : labelOf(n))
            : n.state === 'me' && !n.soft
              ? 'Your action'
              : n.soft
                ? 'Opening question'
                : labelOf(n)}
        </span>
        <b>{n.title}</b>
        {n.ask && <small>{n.ask}</small>}
      </span>
      <ChevronRight size={15} />
    </button>
  );
}
function Index() {
  const { model, mode, hits, setQuery, query, setLimit, limit } = useMap();
  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  useLayoutEffect(() => {
    if (inputRef.current) inputRef.current.focus({ preventScroll: true });
  }, [mode]);
  useLayoutEffect(() => {
    scrollRef.current.scrollTop = 0;
  }, [query, limit]);
  const isSearch = mode === 'search',
    path = mode.startsWith('walk:') ? model.paths?.[mode.slice(5)] : null,
    chain = mode.startsWith('chain:') ? mode.slice(6) : null;
  const first = hits.filter((n) => !n.soft),
    second = hits.filter((n) => n.soft);
  return (
    <>
      {chain ? (
        <div className="filterLead">
          <h2>
            <Route size={17} />
            Full chain <span>{hits.length}</span>
          </h2>
          <p className="sectionDesc">Only links where a change can affect the result.</p>
        </div>
      ) : path ? (
        <div className="filterLead">
          <h2>
            <Route size={18} />
            {path.title}
          </h2>
          <p className="sectionDesc">Follow the story one step at a time or open any node.</p>
        </div>
      ) : isSearch ? (
        <div className="queryWrap">
          <div className="query">
            <Search size={16} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search map"
              placeholder={model.git ? "Text, node, № message, hash" : "Text, node, № message"}
              autoCapitalize="off"
              autoCorrect="off"
            />
            {query && (
              <Btn
                title="Clear"
                onClick={() => {
                  setQuery('');
                  inputRef.current.focus();
                }}
              >
                <X size={15} />
              </Btn>
            )}
          </div>
          <div className="searchSub">
            <SelectField aria-label="Search scope" value={limit} onChange={(e) => setLimit(e.target.value)}>
              <option value="all">All topics</option>
              {model.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </SelectField>
            <span aria-live="polite">Matches {hits.length}</span>
          </div>
        </div>
      ) : (
        <div className="filterLead">
          <h2>
            <Dot state={mode} />
            {filterTitle(model, mode)} <span>{hits.length}</span>
          </h2>
          <p className="sectionDesc">
            {mode === 'me'
              ? model.format === 'notes'
                ? 'Questions and decisions that need a reply.'
                : 'Work that depends on your action comes first, followed by conversation starters.'
              : modes[mode].desc}
          </p>
        </div>
      )}
      <div className="paperContent resultList" ref={scrollRef} tabIndex={0}>
        {hits.length === 0 && (
          <div className="empty">
            <ScanSearch size={28} />
            <b>{isSearch ? 'No matches' : mode === 'me' ? 'No reply needed yet' : 'Nothing here yet'}</b>
            {isSearch && <span>Try a different word or choose all topics.</span>}
          </div>
        )}
        {mode === 'me' ? (
          <>
            {first.length > 0 && (
              <>
                <h4 className="asideHeading">Action needed · {first.length}</h4>
                {first.map((n) => (
                  <Result n={n} key={n.id} />
                ))}
              </>
            )}
            {second.length > 0 && (
              <>
                <h4 className="asideHeading">Opening questions · {second.length}</h4>
                {second.map((n) => (
                  <Result n={n} key={n.id} />
                ))}
              </>
            )}
          </>
        ) : chain ? (
          <BranchList id={chain} />
        ) : (
          hits.map((n) => <Result n={n} key={n.id} />)
        )}
      </div>
    </>
  );
}
function BranchList({ id }) {
  const { model } = useMap();
  const item = model.lookup.get(id);
  if (!item) return null;
  const { before, after } = lineage(model, id);
  return [
    ['Supporting material', before],
    ['Selected node', [item]],
    ['What depends on it', after],
  ].map(([label, rows]) =>
    rows.length ? (
      <section key={label} className="branchRows">
        <h4 className="asideHeading">
          {label} · {rows.length}
        </h4>
        {rows.map((n) => (
          <Result n={n} key={n.id} />
        ))}
      </section>
    ) : null,
  );
}
function Help() {
  const { model, openMode } = useMap();
  return (
    <div className="paperContent guide" tabIndex={0}>
      <h2>How to read the map</h2>
      <p>
        Drag or pan with two fingers. To zoom, pinch, use − and + or
        scroll with Ctrl or ⌘.
      </p>
      <p>
        Select a node and open Links to follow a decision. Click the background or press Esc to close the
        panel.
      </p>
      {model.format === 'notes' && (
        <p>
          Solid arrows connect inputs to conclusions. Dashed lines provide context. Choose Full chain
          to see what depends on a node.
        </p>
      )}
      <h4 className="asideHeading">Map filters</h4>
      {Object.entries(modes)
        .filter(([k]) => k !== 'review' || model.format === 'notes')
        .map(([k, v]) => (
          <button className="keyline" key={k} onClick={() => openMode(k)}>
            <Dot state={k} />
            {v.title}
            <span>{model.stateLists[k].length}</span>
            <ChevronRight size={14} />
          </button>
        ))}
      <h4 className="asideHeading">About this snapshot</h4>
      <p>
        {model.date} · {totals(model)}. {model.scope}
      </p>
      {model.format === 'notes' ? (
        <>
          <p>
            Color shows the state of work. Labels above a node indicate changes, reviews or pending replies.
            When an input changes, the previous decision stands until it is reviewed.
          </p>
          <p>
            Pending replies appear in one list. Reply in chat so the agent can update the files and rebuild
            the snapshot.
          </p>
          <p>
            {model.coverage
              ? 'Incoming items · ' +
                model.coverage +
                '. No node · ' +
                model.unlinked.length +
                '. Review the meaning of each answer separately.'
              : 'No incoming list available. Coverage unknown.'}
          </p>
        </>
      ) : (
        <p>
          States reflect the conversation. The map summarizes the material and marks direct quotes separately.
          This read-only snapshot stays the same when new messages arrive.
        </p>
      )}
      <p className="sectionDesc">React Flow · Markdown</p>
    </div>
  );
}
function Panel() {
  const { model, mode, chosen, close, back, hits, openNode, stack } = useMap();
  const idx = chosen ? hits.findIndex((n) => n.id === chosen.id) : -1;
  const hasBack = !!(chosen && (mode || stack.length));
  const journey = mode?.startsWith('walk:');
  const name = journey
    ? 'All steps'
    : mode === 'search'
      ? 'Search'
      : mode === 'help'
        ? 'How to read the map'
        : mode?.startsWith('chain:')
          ? 'Full chain'
          : modes[mode]
            ? filterTitle(model, mode)
            : 'Map';
  const step = (i) => {
    openNode(hits[(i + hits.length) % hits.length].id, true);
  };
  return (
    <aside className="reader" aria-label={chosen ? 'Node details' : name}>
      <div className="readerNav">
        {hasBack ? (
          <button className="back" onClick={back} title="Back">
            <ArrowLeft size={16} />
            {stack.length ? 'Back' : name}
          </button>
        ) : (
          <span className="navLabel">
            {chosen ? (
              <>
                <BookOpenText size={16} />
                Details
              </>
            ) : mode === 'help' ? (
              <>
                <Compass size={16} />
                Navigation
              </>
            ) : mode === 'search' ? (
              <>
                <Search size={15} />
                Search map
              </>
            ) : (
              <>
                <Layers size={15} />
                {mode?.startsWith('chain:') ? 'Dependencies' : 'All topics'}
              </>
            )}
          </span>
        )}
        <span className="grow" />
        {mode && chosen && idx >= 0 && hits.length > 1 && (
          <div className="folio">
            <Btn disabled={journey && idx === 0} title="Previous node" onClick={() => step(idx - 1)}>
              <ChevronLeft size={15} />
            </Btn>
            <span>
              {idx + 1} / {hits.length}
            </span>
            <Btn
              disabled={journey && idx === hits.length - 1}
              title="Next node"
              onClick={() => step(idx + 1)}
            >
              <ChevronRight size={15} />
            </Btn>
          </div>
        )}
        <Btn title="Close" onClick={close} className="closePanel">
          <X size={18} />
        </Btn>
      </div>
      {chosen ? <Detail key={chosen.id} n={chosen} /> : mode === 'help' ? <Help /> : <Index />}
      {journey && chosen && idx !== -1 && (
        <div className="walkRail">
          <button className="advance" onClick={() => (idx + 1 < hits.length ? step(idx + 1) : close())}>
            <span>{idx + 1 < hits.length ? 'Next' : 'Back to map'}</span>
            <b>{hits[idx + 1]?.title || 'End of story'}</b>
            <ArrowRight size={16} />
          </button>
        </div>
      )}
    </aside>
  );
}
function TopicBar() {
  const { model, navigate, route } = useMap();
  if (model.groups.length <= 1) return null;
  return (
    <nav className="topicBar" aria-label="Topics on one canvas">
      {[{ id: 'all', tab: 'Full map' }, ...model.groups].map((g) => (
        <button key={g.id} data-group={g.id} aria-pressed={g.id === route} onClick={() => navigate(g.id)}>
          {g.id === 'all' ? <LayoutGrid size={14} /> : null}
          {g.tab}
        </button>
      ))}
    </nav>
  );
}
function ScopeBar() {
  const { model, navigate, route, mode, openMode, expanded, toggleExpanded } = useMap();
  return (
    <div className="scopeBar">
      <nav className="scopes" aria-label="Topics on one canvas">
        <button
          className={cx('scope', 'allScope', route === 'all' && 'on')}
          data-group="all"
          aria-pressed={route === 'all'}
          title="Full map"
          aria-label="Full map"
          onClick={() => navigate('all')}
        >
          <LayoutGrid size={16} />
          <span>Full map</span>
        </button>
        {model.groups.map((g) => (
          <button
            key={g.id}
            data-group={g.id}
            aria-pressed={route === g.id}
            className={cx('scope', g.id === route && 'on')}
            onClick={() => navigate(g.id)}
          >
            <Icon name={g.icon} size={16} />
            <span>{g.tab}</span>
          </button>
        ))}
      </nav>
      <div className="headerTools">
        <Btn
          title="Find on map"
          className={cx('searchBtn', mode === 'search' && 'on')}
          onClick={() => openMode('search')}
        >
          <Search size={16} />
          <span>Search</span>
          <kbd>/</kbd>
        </Btn>
        <Btn
          title={expanded ? 'Collapse map' : 'Expand map'}
          onClick={toggleExpanded}
          aria-pressed={expanded}
        >
          {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </Btn>
      </div>
    </div>
  );
}
function Filters({ compact = false }) {
  const { model, mode, openMode, more, setMore, tiny, semanticZoom, setSemanticZoom } = useMap();
  const primary = compact ? (tiny ? ['me', 'review'] : ['me', 'review', 'them']) : ['me', 'them', 'pause'];
  const extra = Object.keys(modes).filter((s) => !primary.includes(s) && (compact || s !== 'review'));
  return (
    <div className="filterline">
      <div className="filterset">
        {primary.map((key) => (
          <button
            key={key}
            className={cx('quick', 'c-' + key, mode === key && 'on')}
            aria-pressed={mode === key}
            data-filter={key}
            onClick={() => openMode(key)}
          >
            {model.stateLists[key].length > 0 && <Dot state={key} />}
            <span>{filterTitle(model, key)}</span>
            <b>{model.stateLists[key].length}</b>
          </button>
        ))}
        <div className="moreBox">
          <Btn
            title="Other states"
            aria-expanded={more}
            className={cx('more', more && 'on', extra.includes(mode) && 'on')}
            onClick={() => setMore(!more)}
          >
            <SlidersHorizontal size={15} />
            <span>{modes[mode] && extra.includes(mode) ? modes[mode].title : 'More'}</span>
            <ChevronDown size={13} />
          </Btn>
          {more && (
            <div className="dropdown">
              {extra.map((k) => (
                <button
                  key={k}
                  className={cx('keyline', mode === k && 'on')}
                  onClick={() => openMode(k)}
                  data-filter={k}
                >
                  <Dot state={k} />
                  {modes[k].title}
                  <span>{model.stateLists[k].length}</span>
                  {mode === k ? <Check size={14} /> : <ChevronRight size={14} />}
                </button>
              ))}
              <SemanticZoomSwitch
                className="keyline"
                active={semanticZoom}
                toggle={() => {
                  setSemanticZoom(!semanticZoom);
                  setMore(false);
                }}
              />
            </div>
          )}
        </div>
      </div>
      {compact && <MapActions />}
      <span className="smallDate">
        <CalendarDays size={13} />
        {model.date}
      </span>
    </div>
  );
}
function MapActions() {
  const { mode, openMode, expanded, toggleExpanded } = useMap();
  return (
    <div className="compactTools">
      <Btn title="Find on map" className={cx(mode === 'search' && 'on')} onClick={() => openMode('search')}>
        <Search size={16} />
      </Btn>
      <Btn
        title={expanded ? 'Collapse map' : 'Expand map'}
        onClick={toggleExpanded}
        aria-pressed={expanded}
      >
        {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </Btn>
    </div>
  );
}
function Tools({ miniAvailable }) {
  const { model, route, fit, scale, showMini, setMini, mode, chosen } = useMap();
  const whole = route === 'all' || model.groups.length === 1;
  const fitTitle = chosen
    ? 'Show selected node'
    : mode
      ? 'Show matching nodes'
      : whole
        ? 'Full map'
        : 'Back to topic';
  return (
    <div className="tools">
      <div className="toolGroup">
        <Btn title="Zoom out" onClick={() => scale(1 / 1.26)}>
          <Minus size={16} />
        </Btn>
        <Btn title="Zoom 100%" className="pct" onClick={() => scale(1, true)}>
          <ZoomGuide />
        </Btn>
        <Btn title="Zoom in" onClick={() => scale(1.26)}>
          <Plus size={16} />
        </Btn>
        <span className="divider" />
        <Btn title={fitTitle} onClick={fit}>
          <Scan size={16} />
        </Btn>
        <DirectionSwitch className="btn" />
      </div>
      {miniAvailable && (
        <div className="toolGroup notTiny">
          <Btn
            title="Minimap"
            className={showMini ? 'on' : ''}
            aria-pressed={showMini}
            onClick={() => setMini(!showMini)}
          >
            <MapIcon size={16} />
          </Btn>
        </div>
      )}
    </div>
  );
}
function Canvas() {
  const {
    model,
    axes,
    openNode,
    navigate,
    chosen,
    mode,
    hits,
    close,
    ready,
    setReady,
    frameRef,
    showMini,
    expanded,
    small,
    onFlowMove,
    startWalk,
    semanticZoom,
    route,
    minZoom,
  } = useMap();
  // A page hosting the web component keeps ordinary wheel scrolling until
  // the user focuses the map. A standalone BB snapshot has its own viewport.
  const [captureWheel, capture] = useState(true);
  useLayoutEffect(() => {
    const area = frameRef.current?.getRootNode();
    if (!area?.host) return;
    const focus = () => capture(true);
    const blur = () => capture(false);
    capture(!!area.activeElement);
    area.host.addEventListener('focusin', focus);
    area.host.addEventListener('focusout', blur);
    return () => {
      area.host.removeEventListener('focusin', focus);
      area.host.removeEventListener('focusout', blur);
    };
  }, [frameRef]);
  const scaleBand = useStore((s) =>
    s.transform[2] < 0.29
      ? 'world'
      : s.transform[2] < 0.54
        ? 'far'
        : s.transform[2] < 0.76
          ? 'medium'
          : s.transform[2] < 0.93
            ? 'normal'
            : 'near',
  );
  // The reader controls detail through zoom. Hover never replaces a card.
  const lod = semanticZoom ? scaleBand : 'near';
  const filtered = mode && mode !== 'help' && hits.length < model.nodes.length;
  // React Flow scales the whole HTML viewport outside the edge SVG.
  const line = useStore((s) => Math.min(20, Math.round(1.35 / s.transform[2])));
  const overview = usesProjectCanvas(model) && scaleBand === 'world';
  const hint = lod === 'world' && !overview ? 'Choose a topic' : 'Select a node to read';
  const flow = useMemo(
    () => FlowData(model, chosen?.id, filtered ? new Set(hits.map((n) => n.id)) : null, route, axes),
    [chosen?.id, model, filtered, hits, route, axes],
  );
  const rf = useReactFlow();
  const showPanel = !!mode || !!chosen;
  const onNodeClick = useCallback(
    (e, n) => {
      openNode(n.id);
    },
    [openNode],
  );
  const miniJump = useCallback(
    (_event, where) =>
      rf.setCenter(where.x, where.y, { zoom: Math.max(0.66, rf.getZoom()), duration: motion() }),
    [rf],
  );
  return (
    <div
      className={cx('frame', expanded && 'expanded', showPanel && 'withReader', chosen && 'inspecting')}
      ref={frameRef}
    >
      <div
        className={cx('canvas', 'lvl-' + lod, 'scale-' + scaleBand, ready && 'ready')}
        data-level={lod}
        style={overview ? { '--map-line': line } : undefined}
      >
        <ReactFlow
          {...flow}
          id="bbflow"
          aria-label="Task and decision graph"
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          minZoom={minZoom}
          maxZoom={ZMAX}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          edgesReconnectable={false}
          elementsSelectable={false}
          connectOnClick={false}
          elevateNodesOnSelect={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          panActivationKeyCode={null}
          preventScrolling={captureWheel}
          zoomOnScroll={false}
          panOnScroll={captureWheel}
          panOnScrollSpeed={0.92}
          zoomOnPinch
          panOnDrag
          zoomOnDoubleClick
          nodeClickDistance={4}
          paneClickDistance={4}
          zoomActivationKeyCode={['Meta', 'Control']}
          onlyRenderVisibleElements={false}
          onInit={() => setReady(true)}
          onNodeClick={onNodeClick}
          onPaneClick={showPanel ? close : undefined}
          onMoveEnd={onFlowMove}
          proOptions={{ hideAttribution: false }}
        >
          {showMini && !showPanel && !overview && (
            <MiniMap
              style={{ width: small ? 84 : 124, height: small ? 56 : 76 }}
              nodeColor={miniColor}
              nodeStrokeWidth={0}
              bgColor="var(--float)"
              position="bottom-right"
              maskColor="var(--mask)"
              maskStrokeColor="var(--mapAccent)"
              maskStrokeWidth={2.2}
              nodeBorderRadius={10}
              pannable
              zoomable
              onClick={miniJump}
              ariaLabel="Minimap. Select a location to go there."
            />
          )}
        </ReactFlow>
        {semanticZoom && <Overview />}
      </div>
      <Tools miniAvailable={!overview} />
      {!showPanel && model.paths?.[route] && scaleBand !== 'world' ? (
        <button className="takeWalk" onClick={() => startWalk(route)}>
          <Route size={15} />
          <span>{model.paths[route].title}</span>
          <ArrowRight size={14} />
        </button>
      ) : (
        !showPanel && (
          <div className="canvasHint">
            <MousePointerClick size={14} />
            <span>{hint}</span>
          </div>
        )
      )}
      {showPanel && <Panel />}
    </div>
  );
}
function App({ model, timeline }) {
  const axes = useVertical() ? verticalAxes : horizontalAxes;
  const [semanticZoom, setSemanticZoom] = useState(false);
  const latest = timeline && timeline.step === timeline.frames.length - 1;
  const git = useMemo(() => (latest ? summarizeGit(model.git, model.lookup) : null), [latest, model]);
  const [route, setRoute] = useState(() => initialRoute(model)),
    [mode, setMode] = useState(null),
    [selection, setChosen] = useState(null);
  const chosen = selection ? model.lookup.get(selection.id) || null : null;
  const [tab, setTab] = useState('note'),
    [query, setQuery] = useState(''),
    [limit, setLimit] = useState('all');
  const [more, setMore] = useState(false),
    [expanded, setExpanded] = useState(false),
    [showMini, setMini] = useState(!model.demo && model.nodes.length > 8),
    [stack, setStack] = useState([]);
  useLayoutEffect(() => {
    if (timeline) setStack([]);
  }, [timeline]);
  const [ready, setReady] = useState(false),
    [size, setSize] = useState({ w: 0, h: 0 }),
    [token, bump] = useState(0);
  const rf = useReactFlow();
  const frameRef = useRef(null),
    before = useRef(null),
    moved = useRef(false),
    restore = useRef(null),
    initial = useRef(true);
  const small = size.w < 648;
  const minZoom =
    usesProjectCanvas(model) && size.w && size.h
      ? Math.min(ZMIN, projectViewport(axes.bounds(model.all), size.w, size.h).zoom)
      : ZMIN;
  const hits = useMemo(() => {
    if (mode?.startsWith('chain:')) return lineage(model, mode.slice(6)).all;
    if (mode?.startsWith('walk:')) return model.paths[mode.slice(5)].steps.map((id) => model.lookup.get(id));
    if (mode === 'search') {
      const q = norm(query);
      const words = q.split(' ').filter(Boolean);
      const list = model.nodes.filter((n) => limit === 'all' || n.group === limit);
      if (!words.length) return list;
      const exact = words.length === 1 && /^\d+$/.test(words[0]);
      const rank = (n) => {
        if (exact && n.sources.some((s) => s.seq.includes(+words[0]))) return -4;
        if (norm(n.title).includes(q)) return -3;
        if (n.track === q) return -2;
        if (norm(n.tag).includes(q)) return -1;
        return 0;
      };
      return list
        .filter((n) => words.every((w) => model.term.get(n.id).includes(w)))
        .sort((a, b) => rank(a) - rank(b));
    }
    return model.stateLists[mode] || [];
  }, [mode, query, limit, model]);
  const save = () => {
    if (!mode && !chosen) {
      before.current = { viewport: rf.getViewport(), route, size, axes };
    }
  };
  const close = useCallback(() => {
    setMore(false);
    if (!mode && !chosen) return;
    if (before.current) {
      const last = before.current;
      if (last.axes === axes && last.size.w === size.w && last.size.h === size.h) restore.current = last.viewport;
      setRoute(last.route);
    }
    before.current = null;
    setChosen(null);
    setMode(null);
    setStack([]);
    setTab('note');
    bump((t) => t + 1);
  }, [mode, chosen, size, axes]);
  const navigate = useCallback((g) => {
    setMore(false);
    setChosen(null);
    setMode(null);
    setStack([]);
    setTab('note');
    setRoute(g);
    bump((t) => t + 1);
    restore.current = null;
    before.current = null;
  }, []);
  const openMode = (key, { toggle = true } = {}) => {
    setMore(false);
    if (toggle && !chosen && key === mode) {
      close();
      return;
    }
    save();
    setMode(key);
    setChosen(null);
    setStack([]);
    setTab('note');
    if (key === 'search' && mode !== 'search') {
      setLimit('all');
      setQuery('');
    }
    bump((t) => t + 1);
  };
  const openNode = useCallback(
    (id, replace = false, section) => {
      const n = model.lookup.get(id);
      if (!n) return;
      save();
      if (chosen && chosen.id !== n.id && !replace)
        setStack((list) => [...list.slice(-39), { id: chosen.id, tab }]);
      else if (replace) setStack([]);
      if (section || chosen?.id !== n.id) setTab(section ?? 'note');
      setMore(false);
      setChosen(n);
      setRoute(n.group);
      bump((t) => t + 1);
    },
    [chosen, tab, mode, route, rf, model, size, axes],
  );
  const openGitNode = (id) => {
    openNode(id);
    setTab('note');
    // The trigger is now inside a collapsed report or an unmounted note.
    requestAnimationFrame(() => frameRef.current?.querySelector('.paperContent')?.focus());
  };
  const startWalk = (id) => {
    const routePath = model.paths[id];
    if (!routePath || !routePath.steps.length) return;
    openNode(routePath.steps[0], true);
    setMode('walk:' + id);
    setTab('note');
  };
  const back = () => {
    if (stack.length) {
      const { id, tab } = stack.at(-1),
        n = model.lookup.get(id);
      setStack(stack.slice(0, -1));
      setChosen(n);
      setRoute(n.group);
      setTab(tab);
      return;
    }
    if (mode && chosen) {
      setChosen(null);
      setTab('note');
      setRoute(before.current?.route || initialRoute(model));
      return;
    }
    close();
  };
  const viewportRect = () => {
    const r = frameRef.current,
      aside = r?.querySelector('.reader');
    const aw = aside?.offsetWidth || 0,
      ah = aside?.offsetHeight || 0;
    return { w: (r?.clientWidth || 0) - (small ? 0 : aw), h: (r?.clientHeight || 0) - (small ? ah : 0) };
  };
  const fit = useCallback(
    (duration = motion()) => {
      if (!ready || !frameRef.current) return;
      const { w, h } = viewportRect();
      if (!w || !h) return;
      const viewportFor = (box, ...args) => fitGrid(axes.bounds(box), ...args);
      let dest;
      if (chosen && usesProjectCanvas(model) && !mode?.startsWith('walk:')) {
        // Keep the entire fork in sight. A remote cross-reference should not
        // zoom all the way back out while the user is reading one step.
        const neighbors = model.adjacent.get(chosen.id).map((edge) => edge.peer);
        const nearby = neighbors.filter((n) => Math.abs(n.x - chosen.x) < 1.76);
        const area = boundsFor([chosen, ...nearby]);
        dest = viewportFor(area, w, h - (small ? 5 : 58), 1.04, small ? 14 : 22, minZoom);
      } else if (chosen) {
        const { x, y } = chosen;
        const linked = model.adjacent
          .get(chosen.id)
          .filter((r) => !r.context)
          .map((r) => r.peer);
        const idx = mode?.startsWith('walk:') ? hits.findIndex((n) => n.id === chosen.id) : -1;
        const previous = idx > 0 ? hits[idx - 1] : null;
        const local = linked.filter((n) => Math.abs(n.x - x) < 1.76 && Math.abs(n.y - y) < 1.67);
        const pair = previous && local.includes(previous) ? previous : local.length === 1 ? local[0] : null;
        const hh = h - (small ? 5 : 58);
        const target = viewportFor([x, y, x, y], w, hh, 1.04, 15);
        const both = pair && viewportFor(boundsFor([chosen, pair]), w, hh, 1.04, small ? 14 : 20);
        const nearby = viewportFor(boundsFor([chosen, ...local]), w, hh, 1.04, small ? 14 : 22);
        dest = both && both.zoom >= 0.57 ? both : nearby.zoom >= 0.66 ? nearby : target;
      } else if (mode && mode !== 'help' && hits.length && hits.length < model.nodes.length) {
        dest = viewportFor(boundsFor(hits), w, h - (small ? 8 : 54), 1, 18, minZoom);
      } else if (
        usesProjectCanvas(model) &&
        (model.groups.length === 1 || route === 'all' || mode === 'search')
      ) {
        dest = projectViewport(axes.bounds(model.all), w, h);
      } else if (route === 'all' || mode === 'search') {
        dest = viewportFor(model.all, w, h - (small ? 8 : 60), 1, small && !model.topicLayout ? 16 : 34);
      } else {
        const g = model.byGroup.get(route);
        dest = viewportFor(g.focus, w, h - (small ? 54 : 68), 1.16, w < 460 ? 16 : 27);
        if (w < 380 && !mode && !chosen) dest.y -= 5;
        if (model.nodes[0]?.compact && w < 565) dest.y += 8;
      }
      moved.current = false;
      rf.setViewport(dest, { duration: typeof duration === 'number' ? duration : motion() });
    },
    [ready, chosen, mode, hits, route, small, model, rf, minZoom, axes],
  );
  useLayoutEffect(() => {
    const r = frameRef.current;
    const adjust = () =>
      setSize((prev) =>
        prev.w === r.clientWidth && prev.h === r.clientHeight ? prev : { w: r.clientWidth, h: r.clientHeight },
      );
    adjust();
    const observer = new ResizeObserver(adjust);
    observer.observe(r);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!ready || !size.w) return;
    if (moved.current) {
      moved.current = false;
      return;
    }
    if (restore.current) {
      const v = restore.current;
      restore.current = null;
      rf.setViewport(v, { duration: motion() });
      return;
    }
    const first = initial.current;
    initial.current = false;
    fit(first ? 0 : motion());
  }, [ready, size, route, mode, chosen, token, hits, fit]);
  useEffect(() => {
    if (!more) return;
    const dismiss = (e) => {
      if (!e.composedPath().some((part) => part.classList?.contains('moreBox'))) setMore(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [more]);
  const scale = (times, absolute = false) => {
    const { w, h } = viewportRect(),
      v = rf.getViewport();
    const zoom = clamp(absolute ? times : v.zoom * times, minZoom, ZMAX),
      f = zoom / v.zoom;
    rf.setViewport(
      { x: w / 2 + (v.x - w / 2) * f, y: h / 2 + (v.y - h / 2) * f, zoom },
      { duration: Math.min(140, motion()) },
    );
  };
  useEffect(() => {
    const keys = (e) => {
      if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.key === 'Escape') {
        if (more) setMore(false);
        else if (mode || chosen) back();
        else if (expanded) setExpanded(false);
        return;
      }
      if (e.target.matches('input,textarea,select')) {
        if (e.key === 'Enter' && mode === 'search' && hits.length && !chosen && e.target.matches('input'))
          openNode(hits[0].id);
        return;
      }
      const focused = e.target.closest?.('.react-flow__node');
      if (e.target.closest?.('[data-counter]')) return;
      if (focused && [' ', 'Enter'].includes(e.key)) {
        e.preventDefault();
        openNode(focused.getAttribute('data-id'));
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        openMode('search');
      } else if (e.key === '+' || e.key === '=') scale(1.26);
      else if (e.key === '-') scale(1 / 1.26);
      else if (e.key === '0') fit();
    };
    const root = frameRef.current?.getRootNode();
    const receiver = root?.host ? root : window;
    receiver.addEventListener('keydown', keys);
    return () => receiver.removeEventListener('keydown', keys);
  });
  const onFlowMove = useCallback(
    (event, v) => {
      if (!event || mode || chosen || !size.w || usesProjectCanvas(model)) return;
      const px = (size.w / 2 - v.x) / v.zoom,
        py = (size.h / 2 - v.y) / v.zoom;
      if (v.zoom < 0.29) {
        if (route !== 'all') {
          moved.current = true;
          setRoute('all');
        }
        return;
      }
      const distance = (n) => {
        const [x, y] = axes.point(n.x, n.y);
        return Math.hypot(x - px, y - py);
      };
      const nearest = model.nodes.reduce((a, b) => distance(b) < distance(a) ? b : a);
      if (nearest.group !== route) {
        moved.current = true;
        setRoute(nearest.group);
      }
    },
    [mode, chosen, size, route, model, axes],
  );
  return (
    <Context.Provider
      value={{
        model,
        axes,
        git,
        openGitNode,
        chosen,
        mode,
        stack,
        route,
        navigate,
        openMode,
        openNode,
        startWalk,
        close,
        back,
        tab,
        setTab,
        query,
        setQuery,
        hits,
        limit,
        setLimit,
        more,
        setMore,
        semanticZoom,
        setSemanticZoom,
        expanded,
        toggleExpanded: () => setExpanded((x) => !x),
        showMini,
        setMini,
        minZoom,
        scale,
        fit: () => fit(),
        ready,
        setReady,
        frameRef,
        small,
        tiny: size.w <= 446,
        onFlowMove,
      }}
    >
      <div
        className={cx(
          'workMap',
          model.identity && 'meatMap',
          model.groups.length > 1 && timeline && 'withTopics',
        )}
      >
        {timeline ? (
          <Header
            model={model}
            timeline={timeline}
            openNode={openNode}
            openMode={openMode}
            git={git}
            openGitNode={openGitNode}
          />
        ) : (
          <ScopeBar />
        )}
        {timeline && <TopicBar />}
        <Filters compact={!!timeline} />
        <Canvas />
        <footer className="minor">
          <span className="liveLabel">
            <Eye size={14} />
            Read only
          </span>
          <span className="stat">{totals(model)}</span>
          <span className="grow" />
          <button className="legendBtn" onClick={() => openMode('help')}>
            <CircleHelp size={14} />
            How to read
          </button>
        </footer>
      </div>
    </Context.Provider>
  );
}
export function WorkMap({ data, timeline }) {
  const model = useMemo(() => compile(data), [data]);
  return (
    <ReactFlowProvider>
      <App model={model} timeline={timeline} />
    </ReactFlowProvider>
  );
}
