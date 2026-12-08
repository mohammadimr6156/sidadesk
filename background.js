/**
 * SidaDesk - Background Service Worker (Manifest V3)
 * Opens the extension Side Panel when the toolbar icon is clicked.
 */

function configureSidePanel() {
  if (chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === 'function') {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => {
        console.warn('[SidaDesk] Failed to set sidePanel behavior:', err);
      });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  configureSidePanel();
});

chrome.runtime.onStartup.addListener(() => {
  configureSidePanel();
});

configureSidePanel();
