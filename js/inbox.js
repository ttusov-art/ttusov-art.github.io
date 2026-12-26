// The suggestions inbox (a Google Apps Script, see suggestions-inbox.gs): the only file that talks to it.
// Also keeps, on this device: its address and keys, the list of suggestions sent, and those waiting for a connection.

import { saveJSON } from './prefs.js';

export const newSugId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
// where the inbox is: links.json "_suggest" (remembered), or typed in Settings by the moderator
export function sugUrl() {
  try {
    return (localStorage.getItem('pc-sugurl') || '').trim();
  } catch (e) {
    return '';
  }
}
export function sugKey() {
  try {
    return localStorage.getItem('pc-sugkey') || '';
  } catch (e) {
    return '';
  }
}
export function appKey() {
  try {
    return localStorage.getItem('pc-appkey') || '';
  } catch (e) {
    return '';
  }
}
// a random tag of this phone, sent with its suggestions: an approver can never decide on suggestions from their own phone
export function devTag() {
  try {
    let d = localStorage.getItem('pc-dev');
    if (!d) {
      d = newSugId();
      localStorage.setItem('pc-dev', d);
    }
    return d;
  } catch (e) {
    return '';
  }
}

// suggestions sent from this device, newest first; and the ones waiting for a connection
export function sugList() {
  try {
    return JSON.parse(localStorage.getItem('pc-sugs') || '[]');
  } catch (e) {
    return [];
  }
}
export const sugListSave = (l) => saveJSON('pc-sugs', l.slice(0, 200), 'the list of your suggestions');
export function sugQueue() {
  try {
    return JSON.parse(localStorage.getItem('pc-sugq') || '[]');
  } catch (e) {
    return [];
  }
}
// false = not kept (storage full)
export const sugQueueSave = (q) => saveJSON('pc-sugq', q, 'the suggestion that waits for a connection');
export async function sugPost(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'the inbox said no');
  return j;
}
export async function sugGet(url, params) {
  const u = new URL(url);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u.href);
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'the inbox said no');
  return j;
}

// puts changed entries back into the list; entries added in the meantime stay
export function sugListUpdate(changed) {
  sugListSave(sugList().map((x) => changed.find((c) => c.id === x.id) || x));
}

// sends what waited for a connection; suggestions added to the queue in the meantime stay in it
export async function flushSugQueue() {
  const finished = new Set(); // sent, or refused for good
  const sent = new Set();
  for (const it of sugQueue()) {
    try {
      await sugPost(it.url, it.body);
      sent.add(it.body.id);
      finished.add(it.body.id);
    } catch (e) {
      if (/too big|bad|empty/.test(e.message || '')) finished.add(it.body.id);
    }
  }
  if (!finished.size) return;
  sugQueueSave(sugQueue().filter((it) => !finished.has(it.body.id)));
  sugListUpdate(
    sugList()
      .filter((x) => sent.has(x.id))
      .map((x) => ({ ...x, status: 'sent' })),
  );
}
