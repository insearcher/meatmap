import React from 'react';
import mark from '../brand/mm.svg';

const logo = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(mark);
export function Wordmark({ title }) {
  return (
    <div className="identity">
      <img className="mark" height="20" width="35" src={logo} alt="Meat Map" />
      {title && <strong>{title}</strong>}
    </div>
  );
}
