// Sandboxed preload: exposes domain methods only. No raw ipcRenderer, filesystem, shell or URL launching.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { SpecwingApi } from '../shared/api';

const call = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(`sw:${channel}`, ...args);

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: SpecwingApi = {
  version: process.env.SPECWING_VERSION ?? '0.1.0',
  platform: process.platform,
  chooseRepository: () => call('chooseRepository'),
  trySample: () => call('trySample'),
  snapshot: () => call('snapshot'),
  eventsAfter: (cursor) => call('eventsAfter', cursor),
  taskDetail: (taskId) => call('taskDetail', taskId),
  taskDiff: (taskId, revision) => call('taskDiff', taskId, revision),
  assignTask: (input) => call('assignTask', input),
  answerDecision: (input) => call('answerDecision', input),
  cancelAttempt: (taskId) => call('cancelTask', taskId),
  pauseTask: (taskId) => call('pauseTask', taskId),
  retryTask: (taskId) => call('retryTask', taskId),
  renameTask: (taskId, title) => call('renameTask', taskId, title),
  acceptCriterion: (input) => call('acceptCriterion', input),
  reviewHunk: (input) => call('reviewHunk', input),
  sendReviewNotes: (taskId) => call('sendReviewNotes', taskId),
  exportPatch: (taskId) => call('exportPatch', taskId),
  saveReport: (taskId) => call('saveReport', taskId),
  copyText: (text) => call('copyText', text),
  artifactImage: (id) => call('artifactImage', id),
  checkLog: (runId) => call('checkLog', runId),
  openExternal: (url) => call('openExternal', url),
  showPreview: (input) => call('showPreview', input),
  hidePreview: () => call('hidePreview'),
  saveWorker: (w) => call('saveWorker', w),
  saveConnection: (c) => call('saveConnection', c),
  chooseExecutable: (id) => call('chooseExecutable', id),
  probeConnection: (id, live) => call('probeConnection', id, live),
  getDefaultTeam: () => call('getDefaultTeam'),
  setDefaultTeam: (team) => call('setDefaultTeam', team),
  activeRules: (projectId) => call('activeRules', projectId),
  ruleHistory: (id) => call('ruleHistory', id),
  saveRule: (input) => call('saveRule', input),
  retireRule: (id) => call('retireRule', id),
  exportMetrics: () => call('exportMetrics'),
  loadUiState: () => call('loadUiState'),
  saveUiState: (s) => call('saveUiState', s),
  listSkills: () => call('listSkills'),
  installSkillGit: (url, subpath) => call('installSkillGit', url, subpath ?? null),
  installSkillFolder: () => call('installSkillFolder'),
  removeSkill: (id) => call('removeSkill', id),
  openSkillsFolder: () => call('openSkillsFolder'),
  listMcp: () => call('listMcp'),
  saveMcp: (server) => call('saveMcp', server),
  removeMcp: (id) => call('removeMcp', id),
  setLoadout: (workerId, loadout) => call('setLoadout', workerId, loadout),
  startJob: (input) => call('startJob', input),
  cancelJob: (id) => call('cancelJob', id),
  jobDiff: (id) => call('jobDiff', id),
  jobLog: (id) => call('jobLog', id),
  runShell: (input) => call('runShell', input),
  stopShell: (termId) => call('stopShell', termId),
  openSystemTerminal: (scope) => call('openSystemTerminal', scope),
  openFolder: (scope) => call('openFolder', scope),
  removeProject: (projectId, cleanup) => call('removeProject', projectId, cleanup),
  discardJob: (id, deleteBranch) => call('discardJob', id, deleteBranch),
  exportJobPatch: (id) => call('exportJobPatch', id),
  setProfile: (workerId, profile) => call('setProfile', workerId, profile),
  dashboard: () => call('dashboard'),
  getAppSettings: () => call('getAppSettings'),
  setAppSettings: (s) => call('setAppSettings', s),
  onTaskEvent: (cb) => subscribe('sw:event', cb),
  onJob: (cb) => subscribe('sw:job', cb),
  onLog: (cb) => subscribe('sw:log', cb),
  onMenu: (cb) => subscribe('sw:menu', cb),
  onOpenTask: (cb) => subscribe('sw:open-task', cb),
};

contextBridge.exposeInMainWorld('specwing', api);
