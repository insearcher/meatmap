import React, { useContext, useEffect, useState } from 'react';
import { marked } from 'marked';
import { sourceLink } from './links.js';
import { materialUrl, messageRef, validMaterials } from '../core/materials.mjs';
import { Icon } from './document-icon.jsx';
import { annotate } from './citations.js';
import { CitationMark, OtherSources, SourceBlock, SourceGap } from './source-notes.jsx';
import { tableWidth } from './table-width.js';

// Resolves an address in the text to another article on this map.
export const ArticleLinks = React.createContext(() => null);

function ArticleLink({ href, children }) {
  const target = useContext(ArticleLinks)(href);
  if (!target) return children;
  if (target.path) return <FileLink target={target}>{children}</FileLink>;
  // Leave a modified click to the browser. It can open the article in a new tab.
  return (
    <a href={target.hash} data-article={target.key} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      target.open();
    }}>
      {children}
    </a>
  );
}

function FileLink({ target: { path, inside, open }, children }) {
  const [listed, list] = useState(false);
  const link = (name, text) => (
    <a key={name} href={'#file/' + encodeURI(name)} data-file={name} title={name} onClick={(e) => {
      e.preventDefault();
      open(name);
    }}>{text}</a>
  );
  if (!inside) return link(path, children);
  return <>
    <a href={'#file/' + encodeURI(path)} role="button" data-folder={path} aria-expanded={listed} title={path} onClick={(e) => {
      e.preventDefault();
      list(!listed);
    }}>{children}</a>
    {listed && <span className="fileList">{inside.map((name) => link(name, name.slice(path.length)))}</span>}
  </>;
}

// The host returns the bytes of a listed picture. Until then, and when it
// cannot, the text keeps the description.
function Picture({ href, text }) {
  const target = useContext(ArticleLinks)(href);
  const [data, show] = useState(null);
  const path = target?.picture && target.path;
  useEffect(() => {
    show(null);
    if (path) return target.picture(show);
  }, [path, target?.edition]);
  if (!path) return text;
  const name = text || path.split('/').at(-1);
  if (!data) return <FileLink target={target}>{name}</FileLink>;
  return (
    <button type="button" className="picture" data-file={path} title={path} onClick={() => target.open(path)}>
      <img src={data} alt={name} />
    </button>
  );
}

// Render a fixed set of Markdown tokens. No document text becomes an element name,
// HTML attribute or resource URL. An image shows only a file that the host lists.
// Without a host it keeps its alternative text.
function plain(tokens) {
  return tokens.map((t) => (t.type === 'html' ? '' : t.tokens ? plain(t.tokens) : t.text || '')).join('');
}

function markdown(tokens, top = false) {
  return tokens.map((t, i) => {
    const children = () => (t.tokens ? markdown(t.tokens) : t.text);
    switch (t.type) {
      case 'citation':
        return <CitationMark key={i} mark={t.mark}/>;
      case 'heading': {
        const Heading = 'h' + t.depth;
        return (
          <Heading key={i} data-section={top ? i : undefined}>
            {children()}
          </Heading>
        );
      }
      case 'text':
      case 'escape':
        return <React.Fragment key={i}>{children()}</React.Fragment>;
      case 'paragraph':
        return <p key={i}>{children()}</p>;
      case 'strong':
        return <strong key={i}>{children()}</strong>;
      case 'em':
        return <em key={i}>{children()}</em>;
      case 'del':
        return <del key={i}>{children()}</del>;
      case 'br':
        return <br key={i} />;
      case 'hr':
        return <hr key={i} />;
      case 'blockquote':
        return <blockquote key={i}>{children()}</blockquote>;
      case 'code':
        return (
          <pre key={i}>
            <code>{t.text}</code>
          </pre>
        );
      case 'codespan':
        return <code key={i}>{t.text}</code>;
      case 'image':
        return <Picture key={i} href={t.href} text={t.text} />;
      case 'link': {
        const href = sourceLink(t.href);
        return href ? (
          <a
            key={i}
            href={href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            referrerPolicy="no-referrer"
          >
            {children()}
          </a>
        ) : (
          <ArticleLink key={i} href={t.href}>{children()}</ArticleLink>
        );
      }
      case 'list': {
        const List = t.ordered ? 'ol' : 'ul';
        return (
          <List key={i} start={t.ordered ? t.start : undefined}>
            {t.items.map((item, k) => (
              <li key={k}>
                {item.task && <input type="checkbox" checked={item.checked} disabled />}
                {markdown(item.tokens)}
              </li>
            ))}
          </List>
        );
      }
      case 'table': {
        const row = (cells, Cell) =>
          cells.map((cell, j) => (
            <Cell key={j} style={{ textAlign: t.align[j] || undefined }}>
              {markdown(cell.tokens)}
            </Cell>
          ));
        return (
          <div key={i} tabIndex={0} role="region" aria-label="Table" className="tableBox">
            <table style={{ minWidth: tableWidth(t.header, t.rows) }}>
              <thead>
                <tr>{row(t.header, 'th')}</tr>
              </thead>
              <tbody>
                {t.rows.map((cells, j) => (
                  <tr key={j}>{row(cells, 'td')}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      default:
        return null;
    }
  });
}

function Material({ item: { ref, label, kind } }) {
  const message = messageRef.test(ref);
  const icon = <Icon name={message ? 'message' : 'external'} />;
  const href = materialUrl(ref);
  const host = href && new URL(href).host;
  if (document.documentElement.hasAttribute('data-mm-bb'))
    return (
      <button type="button" className="original" data-mm-source={ref} data-kind={kind}
        title={message ? 'Open message in BB' : href}>
        {icon} <span>{label}{host && <small> · {host}</small>}</span>
      </button>
    );
  if (message) {
    return (
      <details className="address">
        <summary>{icon} {label}</summary>
        <small>Open in BB with access to the original thread.</small>
        <code>{ref}</code>
      </details>
    );
  }
  return href && (
    <a className="original" data-kind={kind} href={href} target="_blank" rel="noopener noreferrer nofollow"
      title={href} referrerPolicy="no-referrer">
      {icon} <span>{label} <small>· {host}</small></span>
    </a>
  );
}

export function Materials({ items }) {
  return (
    <nav className="originals" aria-label="Original materials">
      <Material item={items[0]} />
      {items.length > 1 && (
        <details>
          <summary>+{items.length - 1} more</summary>
          {items.slice(1).map((item) => <Material key={item.ref} item={item} />)}
        </details>
      )}
    </nav>
  );
}

export function readArticle(body, node) {
  const tokens = marked.lexer(body);
  const outline = tokens.flatMap((t, i) =>
    t.type === 'heading' && t.depth > 1 ? [{ i, depth: t.depth, title: plain(t.tokens) }] : [],
  );
  const { blocks, gaps, questions, uncited } = annotate(tokens, node);
  const content = markdown(tokens, true);
  for (const [i, marks] of blocks)
    content[i] = <SourceBlock key={i} marks={marks}>{content[i]}</SourceBlock>;
  for (const [i, gap] of gaps) content[i] = <SourceGap key={i} gap={gap}/>;
  for (const gap of questions) content.push(<SourceGap key={'gap-' + gap.id} gap={gap}/>);
  if (uncited.length) content.push(<OtherSources key="uncited" items={uncited}/>);
  const items = node?.materials;
  if (items && validMaterials(items) && items.every((m, i) => m.ref === node.sources[i]))
    content.splice(1, 0, <Materials key="originals" items={items} />);
  return { content, outline };
}
