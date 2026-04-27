import { getDatabase } from '../db/database';
import { getSupabase } from './supabase';

const SYNC_TABLES = [
  {
    local: 'projects',
    remote: 'planner_projects',
    columns: ['id', 'name', 'color', 'status', 'notes', 'archived', 'google_calendar_id', 'created_at', 'updated_at'],
    booleanish: ['archived'],
  },
  {
    local: 'task_lists',
    remote: 'planner_task_lists',
    columns: ['id', 'project_id', 'title', 'color', 'position', 'archived', 'google_task_list_id', 'created_at', 'updated_at'],
    booleanish: ['archived'],
  },
  {
    local: 'tasks',
    remote: 'planner_tasks',
    columns: ['id', 'project_id', 'list_id', 'title', 'notes', 'due_date', 'completed', 'target_pomodoros', 'position', 'google_task_id', 'deleted_at', 'created_at', 'updated_at'],
    booleanish: ['completed'],
  },
  {
    local: 'calendar_events',
    remote: 'planner_calendar_events',
    columns: ['id', 'project_id', 'title', 'notes', 'event_date', 'start_at', 'end_at', 'all_day', 'google_event_id', 'deleted_at', 'created_at', 'updated_at'],
    booleanish: ['all_day'],
  },
];

function nowIso() {
  return new Date().toISOString();
}

function asRemote(row, meta) {
  const output = {};
  for (const column of meta.columns) {
    if (meta.booleanish?.includes(column)) output[column] = !!row[column];
    else output[column] = row[column] ?? null;
  }
  return output;
}

function asLocal(row, meta) {
  const output = {};
  for (const column of meta.columns) {
    if (meta.booleanish?.includes(column)) output[column] = row[column] ? 1 : 0;
    else output[column] = row[column] ?? null;
  }
  return output;
}

function isLocalNewer(localRow, remoteRow) {
  const localTime = Date.parse(localRow?.updated_at || '');
  const remoteTime = Date.parse(remoteRow?.updated_at || '');
  return Number.isFinite(localTime) && Number.isFinite(remoteTime) && localTime > remoteTime;
}

async function markSynced(db, table, id, syncedAt) {
  await db.runAsync(
    `UPDATE ${table} SET sync_status = 'synced', last_synced_at = ? WHERE id = ?`,
    [syncedAt, id]
  );
}

async function upsertLocal(db, meta, row, syncedAt) {
  const local = asLocal(row, meta);
  const columns = [...meta.columns, 'sync_status', 'last_synced_at'];
  const placeholders = columns.map(() => '?').join(', ');
  const updates = columns
    .filter((column) => column !== 'id')
    .map((column) => `${column} = excluded.${column}`)
    .join(', ');
  const values = [
    ...meta.columns.map((column) => local[column]),
    'synced',
    syncedAt,
  ];

  await db.runAsync(
    `INSERT INTO ${meta.local} (${columns.join(', ')})
     VALUES (${placeholders})
     ON CONFLICT(id) DO UPDATE SET ${updates}`,
    values
  );
}

async function pushTable(db, supabase, meta, syncedAt) {
  const localRows = await db.getAllAsync(
    `SELECT * FROM ${meta.local}
     WHERE COALESCE(sync_status, 'local') <> 'synced' OR last_synced_at IS NULL
     ORDER BY updated_at ASC`
  );

  let pushed = 0;
  for (const row of localRows) {
    const { error } = await supabase
      .from(meta.remote)
      .upsert(asRemote(row, meta), { onConflict: 'id' });

    if (error) throw new Error(`${meta.remote}: ${error.message}`);
    await markSynced(db, meta.local, row.id, syncedAt);
    pushed += 1;
  }
  return pushed;
}

async function pullTable(db, supabase, meta, syncedAt) {
  const { data, error } = await supabase
    .from(meta.remote)
    .select('*')
    .order('updated_at', { ascending: true })
    .limit(5000);

  if (error) throw new Error(`${meta.remote}: ${error.message}`);

  let pulled = 0;
  for (const remoteRow of data || []) {
    const localRow = await db.getFirstAsync(
      `SELECT id, updated_at, sync_status FROM ${meta.local} WHERE id = ?`,
      [remoteRow.id]
    );

    if (localRow && localRow.sync_status !== 'synced' && isLocalNewer(localRow, remoteRow)) {
      continue;
    }

    await upsertLocal(db, meta, remoteRow, syncedAt);
    pulled += 1;
  }
  return pulled;
}

export async function syncPlannerData() {
  const supabase = getSupabase();
  if (!supabase) return { success: false, error: 'Supabase not configured' };

  const db = await getDatabase();
  const syncedAt = nowIso();
  const result = { success: true, pushed: 0, pulled: 0 };

  for (const meta of SYNC_TABLES) {
    result.pushed += await pushTable(db, supabase, meta, syncedAt);
  }

  for (const meta of SYNC_TABLES) {
    result.pulled += await pullTable(db, supabase, meta, syncedAt);
  }

  return result;
}
