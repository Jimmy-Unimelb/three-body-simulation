import { describe, expect, test } from 'vitest';
import {
  getFullscreenElement,
  getFullscreenUiState,
  isFullscreenSupported
} from './fullscreen.js';

describe('fullscreen UI state', () => {
  test('labels the fullscreen action from current browser state', () => {
    expect(getFullscreenUiState({ isFullscreen: false, isSupported: true })).toEqual({
      buttonText: '全屏',
      disabled: false
    });
    expect(getFullscreenUiState({ isFullscreen: true, isSupported: true })).toEqual({
      buttonText: '退出全屏',
      disabled: false
    });
  });

  test('disables fullscreen when the browser does not support it', () => {
    expect(getFullscreenUiState({ isFullscreen: false, isSupported: false })).toEqual({
      buttonText: '全屏不可用',
      disabled: true
    });
  });

  test('detects standard and WebKit fullscreen support', () => {
    expect(isFullscreenSupported({
      fullscreenEnabled: true,
      documentElement: { requestFullscreen: () => {} }
    })).toBe(true);
    expect(isFullscreenSupported({
      webkitFullscreenEnabled: true,
      documentElement: { webkitRequestFullscreen: () => {} }
    })).toBe(true);
    expect(isFullscreenSupported({
      fullscreenEnabled: false,
      documentElement: { requestFullscreen: () => {} }
    })).toBe(false);
  });

  test('reads standard and WebKit fullscreen elements', () => {
    const standardElement = {};
    const webkitElement = {};
    expect(getFullscreenElement({ fullscreenElement: standardElement })).toBe(standardElement);
    expect(getFullscreenElement({ webkitFullscreenElement: webkitElement })).toBe(webkitElement);
    expect(getFullscreenElement({})).toBe(null);
  });
});
