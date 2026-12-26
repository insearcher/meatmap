import React, { createContext, useContext } from 'react';
import mark from '../brand/mm.svg';

const logo = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(mark);
// BB can say that the map on screen is an earlier copy.
export const MapNote = createContext(null);
export function Wordmark({ title }) {
  const note = useContext(MapNote);
  const project = title && !/^meat\s+map$/i.test(title.trim());
  return (
    <div className="identity">
      <img className="mark" height="20" width="35" src={logo} alt="Meat Map" />
      {project && <strong>{title}</strong>}
      {note && <span className="mapNote" role="status" title={note.title}>{note.text}</span>}
    </div>
  );
}
