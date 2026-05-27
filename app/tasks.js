import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../src/context/ThemeContext';
import TaskKanbanBoard from '../src/components/TaskKanbanBoard';
import {
  archiveTaskList,
  createPlanningTask,
  createTaskList,
  deleteTaskList,
  deletePlanningTask,
  getPlanningTasks,
  getTaskLists,
  setTaskOrder,
  togglePlanningTask,
  updatePlanningTask,
  updateTaskStatus,
} from '../src/db/plannerDatabase';

const { width: SCREEN_W } = Dimensions.get('window');
const CELL_W = Math.floor((SCREEN_W - 40 - 12) / 7);
const DRAG_ROW_HEIGHT = 86;
const LIST_COLORS = ['#2563EB', '#0D9488', '#7C3AED', '#F97316', '#16A34A', '#E5484D', '#111827'];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftDate(s, days) {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDue(dateStr) {
  if (!dateStr) return 'no date';
  const today = todayStr();
  if (dateStr === today) return 'today';
  if (dateStr === shiftDate(today, 1)) return 'tomorrow';
  if (dateStr < today) return 'overdue';
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function buildCalGrid(year, month) {
  const first = new Date(year, month - 1, 1);
  const grid = [];
  for (let i = 0; i < first.getDay(); i++) grid.push(null);
  const days = new Date(year, month, 0).getDate();
  for (let d = 1; d <= days; d++) {
    grid.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  while (grid.length % 7 !== 0) grid.push(null);
  return grid;
}

function groupTasks(tasks, today) {
  const tomorrow = shiftDate(today, 1);
  const week = shiftDate(today, 7);
  return {
    priority: tasks.filter((t) => !t.completed && t.due_date && t.due_date <= today),
    next: tasks.filter((t) => !t.completed && t.due_date && t.due_date > today && t.due_date <= week),
    open: tasks.filter((t) => !t.completed && (!t.due_date || t.due_date > week)),
    doing: tasks.filter((t) => !t.completed && t.status === 'doing'),
    tomorrow: tasks.filter((t) => !t.completed && t.due_date === tomorrow),
    done: tasks.filter((t) => !!t.completed),
  };
}

function clampIndex(value, max) {
  return Math.max(0, Math.min(value, max));
}

function reorderItems(items, fromIndex, toIndex) {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export default function TasksScreen({ isTab = false }) {
  const C = useTheme();
  const today = todayStr();
  const now = new Date();

  const [lists, setLists] = useState([]);
  const [selectedListId, setSelectedListId] = useState('focus-list');
  const [tasks, setTasks] = useState([]);
  const [viewMode, setViewMode] = useState('board');

  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);
  const [calSelected, setCalSelected] = useState(today);

  const [showAdd, setShowAdd] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const [addListId, setAddListId] = useState('focus-list');
  const [addDue, setAddDue] = useState(today);
  const [addNotes, setAddNotes] = useState('');
  const [addPoms, setAddPoms] = useState('1');
  const [addStatus, setAddStatus] = useState('todo');
  const [saving, setSaving] = useState(false);

  const [editingTask, setEditingTask] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editListId, setEditListId] = useState('');
  const [editDue, setEditDue] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editPoms, setEditPoms] = useState('1');

  const [showManage, setShowManage] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListColor, setNewListColor] = useState(LIST_COLORS[0]);
  const [actionTask, setActionTask] = useState(null);
  const [pendingDeleteTask, setPendingDeleteTask] = useState(null);
  const [pendingArchiveList, setPendingArchiveList] = useState(null);
  const [pendingDeleteList, setPendingDeleteList] = useState(null);

  useFocusEffect(useCallback(() => {
    load();
  }, [selectedListId]));

  async function load() {
    await loadForList(selectedListId);
  }

  async function loadForList(listId) {
    const ls = await getTaskLists();
    const resolvedListId = listId === 'all' || ls.some((list) => list.id === listId)
      ? listId
      : (ls[0]?.id || 'all');
    const ts = await getPlanningTasks({
      listId: resolvedListId === 'all' ? null : resolvedListId,
      includeCompleted: true,
      orderByPosition: true,
    });
    setLists(ls);
    setTasks(ts);
    if (resolvedListId !== selectedListId) {
      setSelectedListId(resolvedListId);
    }
    if (resolvedListId !== 'all') {
      setAddListId(resolvedListId);
    } else if (ls.length && !ls.find((list) => list.id === addListId)) {
      setAddListId(ls[0].id);
    }
  }

  function openAddTask(status = 'todo') {
    setAddStatus(status);
    setAddListId(selectedListId === 'all' ? (lists[0]?.id || addListId) : selectedListId);
    setShowAdd(true);
  }

  async function refreshList(listId = selectedListId) {
    await loadForList(listId);
  }

  async function selectList(id) {
    setSelectedListId(id);
    await loadForList(id);
  }

  async function handleToggle(task) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await togglePlanningTask(task.id);
    await refreshList();
  }

  function confirmDelete(task) {
    setActionTask(null);
    setPendingDeleteTask(task);
  }

  async function handleDeleteConfirmed() {
    if (!pendingDeleteTask) return;
    await deletePlanningTask(pendingDeleteTask.id);
    setPendingDeleteTask(null);
    await refreshList();
  }

  async function handleAddTask(statusOverride = addStatus) {
    if (!addTitle.trim()) {
      Alert.alert('Title required', 'Add a short task title first.');
      return;
    }
    setSaving(true);
    try {
      await createPlanningTask({
        title: addTitle.trim(),
        listId: addListId,
        dueDate: addDue || null,
        notes: addNotes || '',
        targetPomodoros: parseInt(addPoms, 10) || 1,
        status: statusOverride,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setAddTitle('');
      setAddDue(today);
      setAddNotes('');
      setAddPoms('1');
      setAddStatus('todo');
      setShowAdd(false);
      await refreshList();
    } finally {
      setSaving(false);
    }
  }

  function openEditTask(task) {
    setEditingTask(task);
    setEditTitle(task.title || '');
    setEditListId(task.list_id || addListId || lists[0]?.id || 'focus-list');
    setEditDue(task.due_date || '');
    setEditNotes(task.notes || '');
    setEditPoms(String(task.target_pomodoros || 1));
  }

  async function handleSaveEdit() {
    if (!editingTask || !editTitle.trim()) return;
    setSaving(true);
    try {
      await updatePlanningTask(editingTask.id, {
        title: editTitle.trim(),
        listId: editListId,
        dueDate: editDue || null,
        notes: editNotes || '',
        targetPomodoros: parseInt(editPoms, 10) || 1,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setEditingTask(null);
      await refreshList();
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(task, status) {
    await updateTaskStatus(task.id, status);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await refreshList();
  }

  async function handleCreateList() {
    if (!newListName.trim()) return;
    const id = await createTaskList({ title: newListName.trim(), color: newListColor });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setNewListName('');
    setSelectedListId(id);
    setAddListId(id);
    await loadForList(id);
  }

  async function handleArchiveConfirmed() {
    if (!pendingArchiveList) return;
    const archivedId = pendingArchiveList.id;
    const nextSelectedId = selectedListId === archivedId ? (lists.find((list) => list.id !== archivedId)?.id || 'all') : selectedListId;
    await archiveTaskList(archivedId);
    setPendingArchiveList(null);
    if (nextSelectedId !== selectedListId) setSelectedListId(nextSelectedId);
    await loadForList(nextSelectedId);
  }

  async function handleDeleteListConfirmed() {
    if (!pendingDeleteList) return;
    const deletedId = pendingDeleteList.id;
    const nextSelectedId = selectedListId === deletedId ? (lists.find((list) => list.id !== deletedId)?.id || 'all') : selectedListId;
    await deleteTaskList(deletedId);
    setPendingDeleteList(null);
    if (nextSelectedId !== selectedListId) setSelectedListId(nextSelectedId);
    await loadForList(nextSelectedId);
  }

  async function handleReorderSection(sectionTasks, nextSectionTasks) {
    if (!sectionTasks.length || !nextSectionTasks.length) return;

    const sectionIds = new Set(sectionTasks.map((task) => task.id));
    const nextSectionQueue = [...nextSectionTasks];
    const nextTasks = tasks.map((task) => (sectionIds.has(task.id) ? nextSectionQueue.shift() : task));

    setTasks(nextTasks);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await setTaskOrder(selectedListId === 'all' ? null : selectedListId, nextTasks.map((task) => task.id));
    await load();
  }

  const grouped = useMemo(() => groupTasks(tasks, today), [tasks, today]);
  const openTasks = tasks.filter((task) => !task.completed);
  const dueNow = grouped.priority.length;
  const selectedList = selectedListId === 'all' ? null : lists.find((list) => list.id === selectedListId);
  const boardTitle = selectedList?.title || 'All tasks';
  const boardColor = selectedList?.color || C.primary;
  const doneCount = tasks.filter((task) => task.completed).length;
  const waitingCount = tasks.filter((task) => !task.completed && task.status === 'waiting').length;

  const calGrid = buildCalGrid(calYear, calMonth);
  const calTaskMap = {};
  tasks.filter((task) => task.due_date && !task.completed).forEach((task) => {
    if (!calTaskMap[task.due_date]) calTaskMap[task.due_date] = [];
    calTaskMap[task.due_date].push(task);
  });
  const calDayTasks = calTaskMap[calSelected] || [];

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[s.container, { backgroundColor: C.background }]}>
        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.header}>
            {!isTab && (
              <TouchableOpacity style={[s.backBtn, { backgroundColor: C.card, borderColor: C.border }]} onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={20} color={C.text} />
              </TouchableOpacity>
            )}
            <View style={s.headerTitleWrap}>
              <Text style={[s.kicker, { color: C.textSecondary }]}>
                {lists.length} lists · {openTasks.length} open
              </Text>
              <Text style={[s.title, { color: C.text }]}>Tasks</Text>
            </View>
            <View style={s.headerActions}>
              <TouchableOpacity
                style={[s.iconBtn, { backgroundColor: C.card, borderColor: C.border }]}
                onPress={() => setShowManage(true)}
                activeOpacity={0.75}
              >
                <Ionicons name="folder-open-outline" size={18} color={C.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.primaryIconBtn, { backgroundColor: C.text }]}
                onPress={() => openAddTask('todo')}
                activeOpacity={0.8}
              >
                <Ionicons name="add" size={22} color={C.background} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={[s.boardCover, { borderColor: C.border }]}>
            <View style={[s.coverBlock, s.coverBlockOne]} />
            <View style={[s.coverBlock, s.coverBlockTwo]} />
            <View style={[s.coverBlock, s.coverBlockThree]} />
          </View>

          <View style={s.pageTitleRow}>
            <View style={[s.pageIcon, { backgroundColor: `${boardColor}18` }]}>
              <Ionicons name="albums-outline" size={25} color={boardColor} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.pageTitle, { color: C.text }]} numberOfLines={1}>{boardTitle}</Text>
              <Text style={[s.pageMeta, { color: C.textSecondary }]} numberOfLines={1}>
                {dueNow} due · {waitingCount} waiting · {doneCount} done
              </Text>
            </View>
          </View>

          <View style={[s.quickAdd, { backgroundColor: C.card, borderColor: C.border }]}>
            <Ionicons name="add" size={18} color={C.primary} />
            <TextInput
              style={[s.quickInput, { color: C.text }]}
              placeholder={`Add to ${boardTitle}`}
              placeholderTextColor={C.textSecondary}
              value={addTitle}
              onChangeText={setAddTitle}
              returnKeyType="done"
              onSubmitEditing={() => handleAddTask('todo')}
            />
            <TouchableOpacity
              style={[s.quickBtn, { backgroundColor: addTitle.trim() ? C.primary : C.panel || C.background }]}
              onPress={() => handleAddTask('todo')}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-forward" size={17} color={addTitle.trim() ? C.white : C.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipsRow}>
            {lists.map((list) => (
              <ListChip
                key={list.id}
                C={C}
                active={selectedListId === list.id}
                label={list.title}
                count={list.task_count}
                color={list.color || C.primary}
                onPress={() => selectList(list.id)}
              />
            ))}
            <ListChip C={C} active={selectedListId === 'all'} label="All lists" onPress={() => selectList('all')} />
            <TouchableOpacity style={[s.manageChip, { backgroundColor: C.card, borderColor: C.border }]} onPress={() => setShowManage(true)}>
              <Ionicons name="add" size={16} color={C.textSecondary} />
              <Text style={[s.manageChipText, { color: C.textSecondary }]}>New list</Text>
            </TouchableOpacity>
          </ScrollView>

          <View style={[s.segmented, { backgroundColor: C.card, borderColor: C.border }]}>
            {[
              ['stack', 'Stack', 'list-outline'],
              ['board', 'Board', 'grid-outline'],
              ['calendar', 'Calendar', 'calendar-outline'],
            ].map(([key, label, icon]) => {
              const active = viewMode === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[s.segmentBtn, active && { backgroundColor: C.text }]}
                  onPress={() => setViewMode(key)}
                >
                  <Ionicons name={icon} size={15} color={active ? C.background : C.textSecondary} />
                  <Text style={[s.segmentText, { color: active ? C.background : C.textSecondary }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {viewMode === 'stack' && (
            <View style={s.stackView}>
              <TaskSection
                C={C}
                title="Now"
                subtitle="Overdue and today"
                color={C.danger}
                tasks={grouped.priority}
                empty="Nothing urgent."
                onPress={openEditTask}
                onToggle={handleToggle}
                onDelete={confirmDelete}
                onStatusChange={handleStatusChange}
                onOpenActions={setActionTask}
                onReorder={handleReorderSection}
              />
              <TaskSection
                C={C}
                title="Next"
                subtitle="This week"
                color={C.primary}
                tasks={grouped.next}
                empty="The week is clear."
                onPress={openEditTask}
                onToggle={handleToggle}
                onDelete={confirmDelete}
                onStatusChange={handleStatusChange}
                onOpenActions={setActionTask}
                onReorder={handleReorderSection}
              />
              <TaskSection
                C={C}
                title="Backlog"
                subtitle="No date or later"
                color={C.teal || C.success}
                tasks={grouped.open}
                empty="No loose ends."
                onPress={openEditTask}
                onToggle={handleToggle}
                onDelete={confirmDelete}
                onStatusChange={handleStatusChange}
                onOpenActions={setActionTask}
                onReorder={handleReorderSection}
              />
              {grouped.done.length > 0 && (
                <TaskSection
                  C={C}
                  title="Done"
                  subtitle="Completed"
                  color={C.success}
                  tasks={grouped.done.slice(0, 8)}
                  empty=""
                  onPress={openEditTask}
                  onToggle={handleToggle}
                  onDelete={confirmDelete}
                  onStatusChange={handleStatusChange}
                  onOpenActions={setActionTask}
                  onReorder={handleReorderSection}
                  muted
                />
              )}
            </View>
          )}

          {viewMode === 'board' && (
            <TaskKanbanBoard
              tasks={tasks}
              C={C}
              showList={selectedListId === 'all'}
              emptyText="Drop a task here"
              onPress={openEditTask}
              onToggle={handleToggle}
              onDelete={confirmDelete}
              onStatusChange={handleStatusChange}
              onOpenActions={setActionTask}
              onAddTask={openAddTask}
            />
          )}

          {viewMode === 'calendar' && (
            <CalendarView
              C={C}
              lists={lists}
              today={today}
              calYear={calYear}
              calMonth={calMonth}
              setCalYear={setCalYear}
              setCalMonth={setCalMonth}
              calSelected={calSelected}
              setCalSelected={setCalSelected}
              calGrid={calGrid}
              calTaskMap={calTaskMap}
              calDayTasks={calDayTasks}
              onPressTask={openEditTask}
              onToggleTask={handleToggle}
              onDeleteTask={confirmDelete}
              onStatusChangeTask={handleStatusChange}
              onOpenActionsTask={setActionTask}
              onReorderTasks={handleReorderSection}
            />
          )}
        </ScrollView>

        <TaskFormModal
          visible={showAdd}
          C={C}
          title="New task"
          saving={saving}
          lists={lists}
          taskTitle={addTitle}
          setTaskTitle={setAddTitle}
          listId={addListId}
          setListId={setAddListId}
          due={addDue}
          setDue={setAddDue}
          notes={addNotes}
          setNotes={setAddNotes}
          poms={addPoms}
          setPoms={setAddPoms}
          onClose={() => {
            setShowAdd(false);
            setAddStatus('todo');
          }}
          onSave={() => handleAddTask()}
          saveLabel="Add task"
          today={today}
        />

        <TaskFormModal
          visible={!!editingTask}
          C={C}
          title="Edit task"
          saving={saving}
          lists={lists}
          taskTitle={editTitle}
          setTaskTitle={setEditTitle}
          listId={editListId}
          setListId={setEditListId}
          due={editDue}
          setDue={setEditDue}
          notes={editNotes}
          setNotes={setEditNotes}
          poms={editPoms}
          setPoms={setEditPoms}
          onClose={() => setEditingTask(null)}
          onSave={handleSaveEdit}
          saveLabel="Save task"
          today={today}
        />

        <ManageListsModal
          visible={showManage}
          C={C}
          lists={lists}
          newListName={newListName}
          setNewListName={setNewListName}
          newListColor={newListColor}
          setNewListColor={setNewListColor}
          onClose={() => setShowManage(false)}
          onCreate={handleCreateList}
          onArchive={setPendingArchiveList}
          onDelete={setPendingDeleteList}
        />

        <TaskActionsSheet
          visible={!!actionTask}
          C={C}
          task={actionTask}
          onClose={() => setActionTask(null)}
          onEdit={(task) => {
            setActionTask(null);
            openEditTask(task);
          }}
          onToggle={async (task) => {
            setActionTask(null);
            await handleToggle(task);
          }}
          onStatusChange={async (task, status) => {
            setActionTask(null);
            await handleStatusChange(task, status);
          }}
          onDelete={confirmDelete}
        />

        <ConfirmSheet
          visible={!!pendingDeleteTask}
          C={C}
          icon="trash-outline"
          title="Delete task?"
          body={pendingDeleteTask ? pendingDeleteTask.title : ''}
          dangerLabel="Delete"
          onCancel={() => setPendingDeleteTask(null)}
          onConfirm={handleDeleteConfirmed}
        />

        <ConfirmSheet
          visible={!!pendingArchiveList}
          C={C}
          icon="archive-outline"
          title="Archive list?"
          body={pendingArchiveList ? `${pendingArchiveList.title} will be hidden. Its tasks stay in your default list.` : ''}
          dangerLabel="Archive"
          onCancel={() => setPendingArchiveList(null)}
          onConfirm={handleArchiveConfirmed}
        />

        <ConfirmSheet
          visible={!!pendingDeleteList}
          C={C}
          icon="trash-outline"
          title="Delete list?"
          body={pendingDeleteList ? `${pendingDeleteList.title} and ${pendingDeleteList.task_count || 0} task${(pendingDeleteList.task_count || 0) === 1 ? '' : 's'} will be permanently deleted.` : ''}
          dangerLabel="Delete"
          onCancel={() => setPendingDeleteList(null)}
          onConfirm={handleDeleteListConfirmed}
        />
      </View>
    </>
  );
}

function MetricTile({ C, label, value, icon, color }) {
  return (
    <View style={[s.metricTile, { backgroundColor: C.card, borderColor: C.border }]}>
      <View style={[s.metricIcon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={icon} size={17} color={color} />
      </View>
      <Text style={[s.metricValue, { color: C.text }]}>{value}</Text>
      <Text style={[s.metricLabel, { color: C.textSecondary }]}>{label}</Text>
    </View>
  );
}

function ListChip({ C, active, label, count, color, onPress }) {
  const activeColor = color || C.text;
  return (
    <TouchableOpacity
      style={[
        s.listChip,
        { backgroundColor: active ? activeColor : C.card, borderColor: active ? activeColor : C.border },
      ]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Text style={[s.listChipText, { color: active ? C.white : C.text }]} numberOfLines={1}>{label}</Text>
      {count > 0 && (
        <View style={[s.listCount, { backgroundColor: active ? 'rgba(255,255,255,0.20)' : C.panel || C.background }]}>
          <Text style={[s.listCountText, { color: active ? C.white : C.textSecondary }]}>{count}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

function TaskSection({ C, title, subtitle, color, tasks, empty, onPress, onToggle, onDelete, onStatusChange, onOpenActions, onReorder, muted }) {
  function handleMove(fromIndex, toIndex) {
    if (!onReorder || fromIndex === toIndex) return;
    onReorder(tasks, reorderItems(tasks, fromIndex, toIndex));
  }

  return (
    <View style={s.taskSection}>
      <View style={s.sectionHeader}>
        <View style={[s.sectionMark, { backgroundColor: color }]} />
        <View style={{ flex: 1 }}>
          <Text style={[s.sectionTitle, { color: C.text }]}>{title}</Text>
          <Text style={[s.sectionSub, { color: C.textSecondary }]}>{subtitle}</Text>
        </View>
        <Text style={[s.sectionCount, { color: C.textSecondary }]}>{tasks.length}</Text>
      </View>
      {tasks.length === 0 ? (
        <View style={[s.emptyPanel, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[s.emptyText, { color: C.textSecondary }]}>{empty}</Text>
        </View>
      ) : (
        tasks.map((task, index) => (
          <TaskRow
            key={task.id}
            task={task}
            C={C}
            muted={muted}
            index={index}
            taskCount={tasks.length}
            onPress={() => onPress(task)}
            onToggle={() => onToggle(task)}
            onDelete={() => onDelete(task)}
            onStatusChange={(status) => onStatusChange(task, status)}
            onOpenActions={() => onOpenActions?.(task)}
            onMove={handleMove}
          />
        ))
      )}
    </View>
  );
}

function TaskRow({ task, C, muted, index, taskCount, onPress, onToggle, onOpenActions, onMove }) {
  const dragY = useRef(new Animated.Value(0)).current;
  const [dragging, setDragging] = useState(false);
  const due = fmtDue(task.due_date);
  const isOverdue = task.due_date && task.due_date < todayStr() && !task.completed;
  const accent = task.list_color || task.project_color || C.primary;
  const status = task.completed ? 'done' : task.status || 'todo';
  const dueColor = isOverdue ? C.danger : due === 'today' ? C.success : C.textSecondary;
  const meta = [
    due,
    task.list_title,
    `${task.target_pomodoros || 1} block${(task.target_pomodoros || 1) === 1 ? '' : 's'}`,
  ].filter(Boolean).join(' · ');
  const canDrag = taskCount > 1 && !!onMove;

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => canDrag,
    onMoveShouldSetPanResponder: (_, gesture) => canDrag && Math.abs(gesture.dy) > 2,
    onPanResponderGrant: () => {
      if (!canDrag) return;
      setDragging(true);
      dragY.setValue(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    onPanResponderMove: (_, gesture) => {
      if (!canDrag) return;
      dragY.setValue(gesture.dy);
    },
    onPanResponderRelease: (_, gesture) => {
      if (!canDrag) return;
      const offset = Math.round(gesture.dy / DRAG_ROW_HEIGHT);
      const nextIndex = clampIndex(index + offset, taskCount - 1);
      setDragging(false);
      dragY.setValue(0);
      if (nextIndex !== index) onMove(index, nextIndex);
    },
    onPanResponderTerminate: () => {
      setDragging(false);
      dragY.setValue(0);
    },
  }), [canDrag, dragY, index, onMove, taskCount]);

  return (
    <Animated.View
      style={[
        dragging && s.dragLift,
        dragging && { transform: [{ translateY: dragY }] },
      ]}
    >
      <TouchableOpacity
        style={[
          s.taskRow,
          { backgroundColor: C.card, borderColor: dragging ? accent : C.border },
          muted && { opacity: 0.74 },
          dragging && { shadowOpacity: 0.14, elevation: 8 },
        ]}
        onPress={onPress}
        activeOpacity={0.76}
      >
        <TouchableOpacity onPress={onToggle} hitSlop={12} style={s.checkWrap}>
          <View style={[
            s.checkCircle,
            { borderColor: status === 'done' ? C.success : accent, backgroundColor: status === 'done' ? C.success : 'transparent' },
          ]}>
            {status === 'done' && <Ionicons name="checkmark" size={14} color={C.white} />}
          </View>
        </TouchableOpacity>
        <View style={s.taskBody}>
          <Text style={[
            s.taskTitle,
            { color: task.completed ? C.textSecondary : C.text },
            task.completed && { textDecorationLine: 'line-through' },
          ]} numberOfLines={2}>
            {task.title}
          </Text>
          {!!task.notes && <Text style={[s.taskNotes, { color: C.textSecondary }]} numberOfLines={1}>{task.notes}</Text>}
          <Text style={[s.taskMetaLine, { color: dueColor }]} numberOfLines={1}>{meta}</Text>
        </View>
        <View style={s.rowTools}>
          <View
            style={[s.dragHandle, { backgroundColor: C.panel || C.background, opacity: canDrag ? 1 : 0.42 }]}
            {...(canDrag ? panResponder.panHandlers : {})}
          >
            <Ionicons name="reorder-three-outline" size={20} color={C.textSecondary} />
          </View>
          <TouchableOpacity style={[s.moreBtn, { backgroundColor: C.panel || C.background }]} onPress={onOpenActions} hitSlop={8}>
            <Ionicons name="ellipsis-horizontal" size={18} color={C.textSecondary} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

function CalendarView({
  C,
  lists,
  today,
  calYear,
  calMonth,
  setCalYear,
  setCalMonth,
  calSelected,
  setCalSelected,
  calGrid,
  calTaskMap,
  calDayTasks,
  onPressTask,
  onToggleTask,
  onDeleteTask,
  onStatusChangeTask,
  onOpenActionsTask,
  onReorderTasks,
}) {
  return (
    <View>
      <View style={[s.calCard, { backgroundColor: C.card, borderColor: C.border }]}>
        <View style={s.calNavRow}>
          <TouchableOpacity onPress={() => { const d = new Date(calYear, calMonth - 2, 1); setCalYear(d.getFullYear()); setCalMonth(d.getMonth() + 1); }} style={s.calNavBtn}>
            <Ionicons name="chevron-back" size={18} color={C.text} />
          </TouchableOpacity>
          <Text style={[s.calMonthLabel, { color: C.text }]}>
            {new Date(calYear, calMonth - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </Text>
          <TouchableOpacity onPress={() => { const d = new Date(calYear, calMonth, 1); setCalYear(d.getFullYear()); setCalMonth(d.getMonth() + 1); }} style={s.calNavBtn}>
            <Ionicons name="chevron-forward" size={18} color={C.text} />
          </TouchableOpacity>
        </View>

        <View style={s.calDowRow}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <Text key={`${d}-${i}`} style={[s.calDow, { color: C.textSecondary, width: CELL_W }]}>{d}</Text>
          ))}
        </View>

        <View style={s.calGrid}>
          {calGrid.map((date, i) => {
            if (!date) return <View key={`blank-${i}`} style={{ width: CELL_W, height: 46 }} />;
            const isToday = date === today;
            const isSelected = date === calSelected;
            const dotTasks = calTaskMap[date] || [];
            return (
              <TouchableOpacity
                key={date}
                style={[
                  s.calCell,
                  { width: CELL_W, height: 46, backgroundColor: isSelected ? C.text : 'transparent' },
                  isToday && !isSelected && { borderColor: C.primary, borderWidth: 1 },
                ]}
                onPress={() => setCalSelected(date)}
                activeOpacity={0.74}
              >
                <Text style={[s.calDayNum, { color: isSelected ? C.background : C.text }]}>
                  {parseInt(date.slice(8), 10)}
                </Text>
                <View style={s.calDots}>
                  {dotTasks.slice(0, 3).map((task, di) => (
                    <View
                      key={`${task.id}-${di}`}
                      style={[s.calDot, { backgroundColor: isSelected ? C.background : (lists.find((l) => l.id === task.list_id)?.color || C.primary) }]}
                    />
                  ))}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <TaskSection
        C={C}
        title={calSelected === today ? 'Today' : new Date(`${calSelected}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
        subtitle="Scheduled tasks"
        color={C.primary}
        tasks={calDayTasks}
        empty="Nothing scheduled."
        onPress={onPressTask}
        onToggle={onToggleTask}
        onDelete={onDeleteTask}
        onStatusChange={onStatusChangeTask}
        onOpenActions={onOpenActionsTask}
        onReorder={onReorderTasks}
      />
    </View>
  );
}

function TaskActionsSheet({ visible, C, task, onClose, onEdit, onToggle, onStatusChange, onDelete }) {
  if (!task) return null;
  const status = task.completed ? 'done' : task.status || 'todo';
  const statusActions = [
    { key: 'todo', icon: 'radio-button-off-outline', label: 'Move to Planning' },
    { key: 'doing', icon: 'ellipse', label: 'Move to In progress' },
    { key: 'waiting', icon: 'time-outline', label: 'Move to Waiting' },
    { key: 'done', icon: 'checkmark-circle-outline', label: 'Move to Done' },
  ];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalOverlay}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onClose} activeOpacity={1} />
        <View style={[s.actionSheet, { backgroundColor: C.card }]}>
          <View style={s.sheetHandleWrap}>
            <View style={[s.sheetHandle, { backgroundColor: C.border }]} />
          </View>
          <Text style={[s.actionSheetTitle, { color: C.text }]} numberOfLines={2}>{task.title}</Text>
          <ActionRow C={C} icon="create-outline" label="Edit details" onPress={() => onEdit(task)} />
          {statusActions.filter((action) => action.key !== status).map((action) => (
            <ActionRow
              key={action.key}
              C={C}
              icon={action.icon}
              label={action.label}
              onPress={() => onStatusChange(task, action.key)}
            />
          ))}
          <ActionRow C={C} icon="trash-outline" label="Delete task" danger onPress={() => onDelete(task)} />
        </View>
      </View>
    </Modal>
  );
}

function ActionRow({ C, icon, label, danger, onPress }) {
  return (
    <TouchableOpacity style={[s.actionSheetRow, { borderTopColor: C.border }]} onPress={onPress} activeOpacity={0.75}>
      <View style={[s.actionSheetIcon, { backgroundColor: danger ? `${C.danger}12` : C.background }]}>
        <Ionicons name={icon} size={18} color={danger ? C.danger : C.text} />
      </View>
      <Text style={[s.actionSheetLabel, { color: danger ? C.danger : C.text }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={C.textSecondary} />
    </TouchableOpacity>
  );
}

function ConfirmSheet({ visible, C, icon, title, body, dangerLabel, onCancel, onConfirm }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={s.confirmOverlay}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onCancel} activeOpacity={1} />
        <View style={[s.confirmCard, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={[s.confirmIcon, { backgroundColor: `${C.danger}12` }]}>
            <Ionicons name={icon} size={22} color={C.danger} />
          </View>
          <Text style={[s.confirmTitle, { color: C.text }]}>{title}</Text>
          {!!body && <Text style={[s.confirmBody, { color: C.textSecondary }]} numberOfLines={3}>{body}</Text>}
          <View style={s.confirmActions}>
            <TouchableOpacity style={[s.confirmCancel, { backgroundColor: C.background, borderColor: C.border }]} onPress={onCancel}>
              <Text style={[s.confirmCancelText, { color: C.text }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.confirmDanger, { backgroundColor: C.danger }]} onPress={onConfirm}>
              <Text style={s.confirmDangerText}>{dangerLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function TaskFormModal({
  visible,
  C,
  title,
  saving,
  lists,
  taskTitle,
  setTaskTitle,
  listId,
  setListId,
  due,
  setDue,
  notes,
  setNotes,
  poms,
  setPoms,
  onClose,
  onSave,
  saveLabel,
  today,
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onClose} activeOpacity={1} />
        <View style={[s.sheet, { backgroundColor: C.card }]}>
          <View style={s.sheetHandleWrap}>
            <View style={[s.sheetHandle, { backgroundColor: C.border }]} />
          </View>
          <View style={s.sheetHeader}>
            <Text style={[s.sheetTitle, { color: C.text }]}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={s.sheetContent} keyboardShouldPersistTaps="handled">
            <TextInput
              style={[s.titleInput, { backgroundColor: C.background, borderColor: C.border, color: C.text }]}
              placeholder="What needs to happen?"
              placeholderTextColor={C.textSecondary}
              value={taskTitle}
              onChangeText={setTaskTitle}
              autoFocus
            />

            <Text style={[s.fieldLabel, { color: C.textSecondary }]}>List</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.modalChipRow}>
              {lists.map((list) => (
                <TouchableOpacity
                  key={list.id}
                  style={[
                    s.modalListChip,
                    { borderColor: list.color || C.border, backgroundColor: listId === list.id ? (list.color || C.primary) : C.background },
                  ]}
                  onPress={() => setListId(list.id)}
                >
                  <Text style={[s.modalListText, { color: listId === list.id ? C.white : C.textSecondary }]}>{list.title}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={[s.fieldLabel, { color: C.textSecondary }]}>Due date</Text>
            <View style={s.dueRow}>
              {[
                ['Today', today],
                ['Tomorrow', shiftDate(today, 1)],
                ['Next week', shiftDate(today, 7)],
                ['None', ''],
              ].map(([label, value]) => (
                <TouchableOpacity
                  key={label}
                  style={[s.dueChip, { borderColor: C.border, backgroundColor: due === value ? C.text : C.background }]}
                  onPress={() => setDue(value)}
                >
                  <Text style={[s.dueChipText, { color: due === value ? C.background : C.textSecondary }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[s.input, { backgroundColor: C.background, borderColor: C.border, color: C.text }]}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={C.textSecondary}
              value={due}
              onChangeText={setDue}
            />
            <TextInput
              style={[s.notesInput, { backgroundColor: C.background, borderColor: C.border, color: C.text }]}
              placeholder="Notes"
              placeholderTextColor={C.textSecondary}
              value={notes}
              onChangeText={setNotes}
              multiline
              textAlignVertical="top"
            />
            <View style={s.pomRow}>
              <Text style={[s.fieldLabel, { color: C.textSecondary, marginBottom: 0 }]}>Focus blocks</Text>
              <TextInput
                style={[s.pomInput, { backgroundColor: C.background, borderColor: C.border, color: C.text }]}
                value={poms}
                onChangeText={setPoms}
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
            <TouchableOpacity
              style={[s.saveBtn, { backgroundColor: C.text }, saving && { opacity: 0.5 }]}
              onPress={onSave}
              disabled={saving}
              activeOpacity={0.8}
            >
              <Text style={[s.saveBtnText, { color: C.background }]}>{saving ? 'Saving...' : saveLabel}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ManageListsModal({
  visible,
  C,
  lists,
  newListName,
  setNewListName,
  newListColor,
  setNewListColor,
  onClose,
  onCreate,
  onArchive,
  onDelete,
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalOverlay}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onClose} activeOpacity={1} />
        <View style={[s.sheet, { backgroundColor: C.card }]}>
          <View style={s.sheetHandleWrap}>
            <View style={[s.sheetHandle, { backgroundColor: C.border }]} />
          </View>
          <View style={s.sheetHeader}>
            <Text style={[s.sheetTitle, { color: C.text }]}>Lists</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={s.sheetContent} keyboardShouldPersistTaps="handled">
            {lists.map((list) => (
              <View key={list.id} style={[s.listManageRow, { borderBottomColor: C.border }]}>
                <View style={[s.listDot, { backgroundColor: list.color || C.primary }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.listManageName, { color: C.text }]}>{list.title}</Text>
                  {!!list.project_name && <Text style={[s.listManageMeta, { color: C.textSecondary }]}>{list.project_name}</Text>}
                </View>
                <Text style={[s.listManageCount, { color: C.textSecondary }]}>{list.task_count || 0}</Text>
                {list.id !== 'focus-list' && (
                  <View style={s.listManageActions}>
                    <TouchableOpacity onPress={() => onArchive(list)} style={[s.listIconBtn, { backgroundColor: C.background }]}>
                      <Ionicons name="archive-outline" size={16} color={C.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => onDelete(list)} style={[s.listIconBtn, { backgroundColor: `${C.danger}12` }]}>
                      <Ionicons name="trash-outline" size={16} color={C.danger} />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}

            <Text style={[s.fieldLabel, { color: C.textSecondary, marginTop: 16 }]}>New list</Text>
            <TextInput
              style={[s.input, { backgroundColor: C.background, borderColor: C.border, color: C.text }]}
              placeholder="List name"
              placeholderTextColor={C.textSecondary}
              value={newListName}
              onChangeText={setNewListName}
            />
            <View style={s.colorRow}>
              {LIST_COLORS.map((color) => (
                <TouchableOpacity
                  key={color}
                  style={[s.colorDot, { backgroundColor: color }, newListColor === color && { borderColor: C.text, borderWidth: 3 }]}
                  onPress={() => setNewListColor(color)}
                />
              ))}
            </View>
            <TouchableOpacity style={[s.saveBtn, { backgroundColor: C.text }]} onPress={onCreate} activeOpacity={0.8}>
              <Text style={[s.saveBtnText, { color: C.background }]}>Create list</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1, backgroundColor: 'transparent' },
  content: { paddingHorizontal: 20, paddingTop: 58, paddingBottom: 42 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  backBtn: { width: 38, height: 38, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitleWrap: { flex: 1 },
  kicker: { fontSize: 12, fontWeight: '800', marginBottom: 1 },
  title: { fontSize: 29, fontWeight: '900' },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  primaryIconBtn: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  boardCover: {
    height: 92,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
    overflow: 'hidden',
    backgroundColor: '#EAF3EF',
  },
  coverBlock: { position: 'absolute', borderRadius: 999 },
  coverBlockOne: { width: 210, height: 92, left: -38, bottom: -30, backgroundColor: '#BDD8C4' },
  coverBlockTwo: { width: 190, height: 92, right: -24, top: -28, backgroundColor: '#A9CBE3' },
  coverBlockThree: { width: 150, height: 68, left: 118, top: 30, backgroundColor: '#E4CFA4' },
  pageTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  pageIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pageTitle: { fontSize: 29, lineHeight: 34, fontWeight: '900' },
  pageMeta: { fontSize: 12, lineHeight: 17, fontWeight: '800', marginTop: 1 },
  heroPanel: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 12,
    overflow: 'hidden',
    shadowColor: '#111827',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  heroRail: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 6 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroLabel: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase', marginBottom: 7 },
  heroTitle: { fontSize: 24, lineHeight: 29, fontWeight: '900' },
  heroSub: { fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 7 },
  progressDial: {
    width: 78,
    height: 78,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressNum: { fontSize: 19, fontWeight: '900' },
  progressText: { fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  progressTrack: { height: 7, borderRadius: 999, marginTop: 16, overflow: 'hidden' },
  progressFill: { height: 7, borderRadius: 999 },
  metricGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  metricTile: { flex: 1, borderRadius: 16, borderWidth: 1, padding: 12, minHeight: 104 },
  metricIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  metricValue: { fontSize: 24, fontWeight: '900' },
  metricLabel: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase', marginTop: 2 },
  quickAdd: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 16, paddingLeft: 12, paddingRight: 8, marginBottom: 10, gap: 8 },
  quickInput: { flex: 1, fontSize: 14, fontWeight: '700', paddingVertical: 11 },
  quickBtn: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  chipsRow: { gap: 7, paddingVertical: 1, paddingRight: 12, marginBottom: 10 },
  listChip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1, paddingVertical: 7, paddingHorizontal: 12, gap: 6, maxWidth: 150 },
  listChipText: { fontSize: 12, fontWeight: '900' },
  listCount: { minWidth: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  listCountText: { fontSize: 11, fontWeight: '900' },
  manageChip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1, paddingVertical: 7, paddingHorizontal: 12, gap: 4 },
  manageChipText: { fontSize: 12, fontWeight: '900' },
  segmented: { display: 'none', flexDirection: 'row', borderRadius: 15, borderWidth: 1, padding: 3, marginBottom: 15 },
  segmentBtn: { flex: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 },
  segmentText: { fontSize: 11, fontWeight: '900' },
  stackView: { gap: 16 },
  taskSection: { gap: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionMark: { width: 7, height: 26, borderRadius: 999 },
  sectionTitle: { fontSize: 18, fontWeight: '900' },
  sectionSub: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', marginTop: 1 },
  sectionCount: { fontSize: 13, fontWeight: '900' },
  emptyPanel: { borderWidth: 1, borderRadius: 15, padding: 14, alignItems: 'center' },
  emptyText: { fontSize: 13, fontWeight: '700' },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 17,
    borderWidth: 1,
    padding: 12,
    gap: 11,
    shadowColor: '#111827',
    shadowOpacity: 0.025,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  checkWrap: { padding: 2 },
  checkCircle: { width: 25, height: 25, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  taskBody: { flex: 1, gap: 3 },
  taskTitle: { fontSize: 15, lineHeight: 20, fontWeight: '900' },
  taskNotes: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
  taskMetaLine: { fontSize: 11, lineHeight: 15, fontWeight: '800' },
  dragLift: { zIndex: 10 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 4, maxWidth: 132 },
  metaText: { fontSize: 10, fontWeight: '900' },
  rowActions: { gap: 6 },
  actionBtn: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTools: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dragHandle: { width: 32, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  moreBtn: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  calCard: { borderRadius: 18, borderWidth: 1, padding: 14, marginBottom: 18 },
  calNavRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  calNavBtn: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  calMonthLabel: { fontSize: 15, fontWeight: '900' },
  calDowRow: { flexDirection: 'row', marginBottom: 5 },
  calDow: { textAlign: 'center', fontSize: 11, fontWeight: '900' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  calCell: { alignItems: 'center', justifyContent: 'center', borderRadius: 13, borderColor: 'transparent' },
  calDayNum: { fontSize: 13, fontWeight: '900' },
  calDots: { flexDirection: 'row', gap: 2, minHeight: 5, marginTop: 3 },
  calDot: { width: 5, height: 5, borderRadius: 3 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,16,32,0.48)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%', paddingBottom: 24 },
  actionSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingBottom: 28 },
  actionSheetTitle: { fontSize: 20, lineHeight: 25, fontWeight: '900', marginBottom: 10 },
  actionSheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: 1 },
  actionSheetIcon: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  actionSheetLabel: { flex: 1, fontSize: 15, fontWeight: '900' },
  confirmOverlay: { flex: 1, backgroundColor: 'rgba(11,16,32,0.52)', justifyContent: 'flex-end', padding: 18 },
  confirmCard: { borderRadius: 22, borderWidth: 1, padding: 20, marginBottom: 12 },
  confirmIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  confirmTitle: { fontSize: 22, lineHeight: 27, fontWeight: '900' },
  confirmBody: { fontSize: 14, lineHeight: 20, fontWeight: '700', marginTop: 8 },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  confirmCancel: { flex: 1, borderRadius: 15, borderWidth: 1, paddingVertical: 13, alignItems: 'center' },
  confirmCancelText: { fontSize: 14, fontWeight: '900' },
  confirmDanger: { flex: 1, borderRadius: 15, paddingVertical: 13, alignItems: 'center' },
  confirmDangerText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  sheetHandleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 4 },
  sheetHandle: { width: 42, height: 4, borderRadius: 999 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  sheetTitle: { fontSize: 22, fontWeight: '900' },
  sheetContent: { paddingHorizontal: 20, paddingBottom: 28 },
  titleInput: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 14, fontSize: 17, fontWeight: '800', marginBottom: 16 },
  fieldLabel: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase', marginBottom: 8 },
  modalChipRow: { gap: 8, paddingBottom: 14 },
  modalListChip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  modalListText: { fontSize: 12, fontWeight: '900' },
  dueRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 10 },
  dueChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  dueChipText: { fontSize: 12, fontWeight: '900' },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14, fontWeight: '700', marginBottom: 14 },
  notesInput: { borderWidth: 1, borderRadius: 14, padding: 13, fontSize: 14, minHeight: 88, marginBottom: 14 },
  pomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  pomInput: { width: 72, borderWidth: 1, borderRadius: 14, paddingVertical: 10, textAlign: 'center', fontSize: 16, fontWeight: '900' },
  saveBtn: { borderRadius: 16, paddingVertical: 15, alignItems: 'center' },
  saveBtnText: { fontSize: 15, fontWeight: '900' },
  listManageRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1 },
  listDot: { width: 13, height: 13, borderRadius: 5 },
  listManageName: { fontSize: 15, fontWeight: '900' },
  listManageMeta: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  listManageCount: { fontSize: 13, fontWeight: '900' },
  listManageActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  listIconBtn: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  archiveBtn: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  colorDot: { width: 30, height: 30, borderRadius: 10, borderColor: 'transparent' },
});
