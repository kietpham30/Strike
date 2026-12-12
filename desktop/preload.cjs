const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld(
  'blacksite',
  Object.freeze({
    platform: process.platform,
    desktop: true,
    version: process.versions.electron,
  }),
);
