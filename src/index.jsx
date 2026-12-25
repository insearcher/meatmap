import React from 'react';
import { createRoot } from 'react-dom/client';
import { DocumentReader } from './documents.jsx';
import { DirectionProvider } from './direction.jsx';

const model = JSON.parse(document.getElementById('graph-data').textContent);
createRoot(document.getElementById('app')).render(
  <DirectionProvider views={model.frames[0].views}><DocumentReader model={model} shareLinks /></DirectionProvider>
);
