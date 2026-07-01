import { describe, expect, test } from 'vitest';
import * as i18n from './i18n.js';
import {
  DEFAULT_LANGUAGE,
  getLanguageLabel,
  SUPPORTED_LANGUAGES,
  translate
} from './i18n.js';

const REQUIRED_HUD_KEYS = [
  'app.documentTitle',
  'app.title',
  'app.status.running',
  'app.status.paused',
  'app.status.error',
  'aria.hud',
  'aria.settingsPanel',
  'aria.presetPanel',
  'aria.musicPanel',
  'aria.cameraPanel',
  'aria.metricsPanel',
  'app.error.webglUnsupported',
  'app.error.webglStartFailed',
  'fileWarning.title',
  'fileWarning.devServer',
  'fileWarning.dist',
  'controls.massA',
  'controls.massB',
  'controls.massC',
  'controls.speed',
  'controls.trailLength',
  'controls.showTrails',
  'controls.showLines',
  'settings.language',
  'actions.pause',
  'actions.resume',
  'actions.reset',
  'actions.random',
  'actions.bestView',
  'actions.fullscreen',
  'camera.free',
  'camera.cinematic',
  'camera.body',
  'camera.follow',
  'metrics.kinetic',
  'metrics.potential',
  'metrics.total',
  'metrics.drift',
  'metrics.angular',
  'metrics.bodies',
  'preset.panel',
  'preset.random',
  'preset.lagrange',
  'preset.figureEight',
  'preset.euler',
  'perturber.panel',
  'perturber.mercury',
  'perturber.venus',
  'perturber.mars',
  'perturber.jupiter',
  'perturber.saturn',
  'perturber.uranus',
  'perturber.neptune',
  'perturber.sun',
  'perturber.blackhole',
  'perturber.bodyCount',
  'placement.button.idle',
  'placement.button.active',
  'placement.status.ready',
  'placement.status.active',
  'placement.status.limit',
  'placement.status.limitWithCount',
  'placement.status.blocked',
  'placement.status.added',
  'label.escapeBody',
  'music.button.on',
  'music.button.off',
  'music.status.idle',
  'music.status.playing',
  'music.status.unsupported',
  'music.status.failed',
  'music.volume',
  'fullscreen.enter',
  'fullscreen.exit',
  'fullscreen.unavailable',
  'fullscreen.status.entered',
  'fullscreen.status.exited',
  'fullscreen.status.unsupported',
  'fullscreen.status.failed',
  'status.collision',
  'status.escape',
  'status.presetLoaded',
  'status.collisionRestarting',
  'status.randomRegenerated',
  'status.absorbed',
  'status.blackHoleMerged',
  'status.removedEscapedPerturbers',
  'warning.textureFallback',
  'warning.backgroundFallback'
];

describe('i18n helpers', () => {
  test('uses English as the default language and exposes requested languages', () => {
    expect(DEFAULT_LANGUAGE).toBe('en');
    expect(SUPPORTED_LANGUAGES.map((language) => language.code)).toEqual(['en', 'zh', 'es', 'ko', 'ja']);
  });

  test('exposes the same required HUD key set in every supported language dictionary', () => {
    expect(i18n.hasTranslation).toBeTypeOf('function');

    SUPPORTED_LANGUAGES.forEach(({ code }) => {
      REQUIRED_HUD_KEYS.forEach((key) => {
        expect(i18n.hasTranslation?.(code, key), `${code}:${key}`).toBe(true);
      });
    });
  });

  test('translates shared HUD labels', () => {
    expect(translate('en', 'app.title')).toBe('3D Three-Body Simulator');
    expect(translate('zh', 'app.title')).toBe('3D 三体模拟');
    expect(translate('es', 'camera.body')).toBe('Vista de cuerpo');
    expect(translate('ko', 'actions.bestView')).toBe('최적 시점');
    expect(translate('ja', 'metrics.angular')).toBe('角運動量');
  });

  test('falls back to English for unknown language or missing key', () => {
    expect(translate('unknown', 'actions.fullscreen')).toBe('Fullscreen');
    expect(translate('zh', 'missing.key')).toBe('missing.key');
  });

  test('formats translated status messages with params', () => {
    expect(translate('en', 'status.absorbed', { absorbed: 'A', mass: '14.00' }))
      .toBe('Black hole absorbed A · mass 14.00');
    expect(translate('zh', 'status.absorbed', { absorbed: 'A', mass: '14.00' }))
      .toBe('黑洞吞噬了 A · 质量 14.00');
    expect(translate('en', 'status.blackHoleMerged', { absorbed: 'Black hole 2', mass: '24.00' }))
      .toBe('Black holes merged with Black hole 2 · mass 24.00');
    expect(translate('en', 'perturber.bodyCount', { count: 3, limit: 12 })).toBe('Bodies 3/12');
    expect(translate('es', 'placement.status.active', { preset: 'Jupiter' }))
      .toBe('Click in view to place: Jupiter');
    expect(translate('zh', 'label.escapeBody', { body: '木星' })).toBe('逃逸 木星');
    expect(translate('en', 'status.escape', { body: 'C' })).toBe('Escape event: body C escaped');
    expect(translate('en', 'status.presetLoaded', { preset: 'Figure-eight periodic orbit' }))
      .toBe('Loaded: Figure-eight periodic orbit');
    expect(translate('zh', 'placement.status.limitWithCount', { limit: 12 })).toBe('扰动体数量已达上限：12');
  });

  test('translates representative HUD and status keys needed by current controls', () => {
    expect(translate('en', 'controls.massA')).toBe('Body A mass');
    expect(translate('zh', 'controls.showLines')).toBe('显示引力线');
    expect(translate('es', 'preset.figureEight')).toBe('Figure-eight periodic orbit');
    expect(translate('ko', 'perturber.blackhole')).toBe('블랙홀');
    expect(translate('ja', 'music.status.playing')).toBe('オープンソース宇宙BGMを再生中');
    expect(translate('en', 'fullscreen.status.failed')).toBe('Fullscreen toggle failed');
    expect(translate('zh', 'warning.backgroundFallback')).toBe('深空背景加载失败，已使用程序化星空');
    expect(translate('en', 'status.collision', { first: 'A', second: 'B' }))
      .toBe('Ending: body A collided with B');
  });

  test('returns human-readable language labels', () => {
    expect(getLanguageLabel('en')).toBe('English');
    expect(getLanguageLabel('ja')).toBe('日本語');
  });
});
