export function getFullscreenUiState({ isFullscreen, isSupported }) {
  if (!isSupported) {
    return {
      buttonText: '全屏不可用',
      disabled: true
    };
  }

  return {
    buttonText: isFullscreen ? '退出全屏' : '全屏',
    disabled: false
  };
}

export function getFullscreenElement(doc = document) {
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

export function isFullscreenSupported(doc = document) {
  const root = doc.documentElement;
  if (!root) return false;
  if (doc.fullscreenEnabled === false || doc.webkitFullscreenEnabled === false) return false;
  return Boolean(root.requestFullscreen || root.webkitRequestFullscreen);
}

export async function requestDocumentFullscreen(doc = document) {
  const root = doc.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!request) return;
  await request.call(root);
}

export async function exitDocumentFullscreen(doc = document) {
  const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  if (!exit) return;
  await exit.call(doc);
}
