import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Animated, Dimensions, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const { width: SCREEN_W } = Dimensions.get('window');
const COLUMN_WIDTH = Math.max(274, Math.min(340, Math.floor(SCREEN_W * 0.78)));

// Long-press duration to activate drag (ms)
const LONG_PRESS_MS = 250;
// Snap threshold: how far (px) to drag before it counts as moving one column
const SNAP_THRESHOLD = COLUMN_WIDTH * 0.42;
// Edge-scroll: px from screen edge that triggers auto-scroll
const EDGE_ZONE = 72;
// Auto-scroll: max px/frame at the very edge of the screen
const MAX_SCROLL_SPEED = 14;
// Auto-scroll tick interval (ms) — ~60fps
const SCROLL_TICK_MS = 16;

const COLUMNS = [
  { key: 'todo',    label: 'Planning',              icon: 'radio-button-off-outline', color: '#2D7DD2', tint: '#EEF6FF' },
  { key: 'doing',   label: 'In progress',           icon: 'ellipse',                  color: '#D99A16', tint: '#FFF8E8' },
  { key: 'done',    label: 'Done',                  icon: 'checkmark-circle',         color: '#27966F', tint: '#EFFAF5' },
  { key: 'waiting', label: 'Waiting for response',  icon: 'time-outline',             color: '#B9794D', tint: '#FFF4ED' },
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

function taskStatus(task) {
  if (task?.completed) return 'done';
  return COLUMNS.some((col) => col.key === task?.status) ? task.status : 'todo';
}

function formatDue(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if (dateStr === todayStr) return 'today';
  if (dateStr < todayStr) return 'overdue';
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function TaskKanbanBoard({
  tasks,
  C,
  showList = false,
  compact = false,
  emptyText = 'Drop a task here',
  onPress,
  onStatusChange,
  onOpenActions,
  onAddTask,
}) {
  const safeTasks = tasks || [];
  const width = compact ? Math.min(COLUMN_WIDTH, 292) : COLUMN_WIDTH;
  const [draggingId, setDraggingId] = React.useState(null);

  // scrollRef — used for programmatic scroll and immediate native prop updates
  const scrollRef = React.useRef(null);
  // Tracks the current horizontal scroll offset (updated by onScroll)
  const scrollXRef = React.useRef(0);
  // Auto-scroll state
  const autoScrollRef = React.useRef(null);          // setInterval handle
  const autoScrollDirRef = React.useRef(0);          // -1 left, 0 off, 1 right
  // Current finger X (absolute screen coords) while dragging — updated by card
  const fingerXRef = React.useRef(0);

  function stopAutoScroll() {
    if (autoScrollRef.current) {
      clearInterval(autoScrollRef.current);
      autoScrollRef.current = null;
    }
    autoScrollDirRef.current = 0;
  }

  // Called every frame while a card is being dragged.
  // fingerX — absolute screen X of the touch point (gesture.moveX).
  function onDragMove(fingerX) {
    fingerXRef.current = fingerX;

    const leftDepth  = clamp(EDGE_ZONE - fingerX, 0, EDGE_ZONE);          // > 0 when in left zone
    const rightDepth = clamp(fingerX - (SCREEN_W - EDGE_ZONE), 0, EDGE_ZONE); // > 0 when in right zone

    const direction = rightDepth > 0 ? 1 : leftDepth > 0 ? -1 : 0;

    if (direction === 0) {
      stopAutoScroll();
      return;
    }

    // Already running in the same direction — let it continue
    if (direction === autoScrollDirRef.current && autoScrollRef.current) return;

    // Direction changed or just entered zone — (re)start
    stopAutoScroll();
    autoScrollDirRef.current = direction;

    autoScrollRef.current = setInterval(() => {
      // Recalculate depth every tick so speed adapts as finger moves within zone
      const fx = fingerXRef.current;
      const ld = clamp(EDGE_ZONE - fx, 0, EDGE_ZONE);
      const rd = clamp(fx - (SCREEN_W - EDGE_ZONE), 0, EDGE_ZONE);
      const depth = direction === 1 ? rd : ld;
      // Speed scales linearly: 0 at zone edge → MAX_SCROLL_SPEED at screen edge
      const speed = Math.max(3, (depth / EDGE_ZONE) * MAX_SCROLL_SPEED);

      const nextX = Math.max(0, scrollXRef.current + direction * speed);
      scrollXRef.current = nextX;
      scrollRef.current?.scrollTo({ x: nextX, animated: false });
    }, SCROLL_TICK_MS);
  }

  function onCardDragStateChange(taskId, active) {
    if (!active) stopAutoScroll();
    setDraggingId(active ? taskId : null);
    // setNativeProps bypasses React's re-render cycle, immediately telling the
    // native ScrollView to stop/start scrolling — closes the one-frame race window.
    scrollRef.current?.setNativeProps({ scrollEnabled: !active });
  }

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      scrollEnabled={!draggingId}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.board}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => { scrollXRef.current = e.nativeEvent.contentOffset.x; }}
    >
      {COLUMNS.map((column, columnIndex) => {
        const columnTasks = safeTasks.filter((task) => taskStatus(task) === column.key);
        return (
          <View
            key={column.key}
            style={[
              styles.column,
              { width, backgroundColor: column.tint, borderColor: `${column.color}22` },
            ]}
          >
            <View style={styles.columnHeader}>
              <View style={[styles.statusPill, { backgroundColor: `${column.color}18` }]}>
                <Ionicons name={column.icon} size={13} color={column.color} />
                <Text style={[styles.statusText, { color: column.color }]} numberOfLines={1}>{column.label}</Text>
              </View>
              <Text style={[styles.count, { color: column.color }]}>{columnTasks.length}</Text>
            </View>

            <View style={styles.columnBody}>
              {columnTasks.map((task) => (
                <KanbanCard
                  key={task.id}
                  task={task}
                  C={C}
                  columns={COLUMNS}
                  columnIndex={columnIndex}
                  showList={showList}
                  scrollXRef={scrollXRef}
                  onPress={() => onPress?.(task)}
                  onStatusChange={(status) => onStatusChange?.(task, status)}
                  onOpenActions={() => onOpenActions?.(task)}
                  onDragStateChange={(active) => onCardDragStateChange(task.id, active)}
                  onDragMove={onDragMove}
                />
              ))}

              {columnTasks.length === 0 && (
                <View style={[styles.empty, { borderColor: `${column.color}20`, backgroundColor: 'rgba(255,255,255,0.46)' }]}>
                  <Text style={[styles.emptyText, { color: C.textSecondary }]}>{emptyText}</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.addCard, { borderColor: `${column.color}22`, backgroundColor: 'rgba(255,255,255,0.56)' }]}
                onPress={() => onAddTask?.(column.key)}
                activeOpacity={0.75}
              >
                <Ionicons name="add" size={18} color={column.color} />
                <Text style={[styles.addText, { color: column.color }]}>New task</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

function KanbanCard({
  task,
  C,
  columns,
  columnIndex,
  showList,
  scrollXRef,
  onPress,
  onOpenActions,
  onStatusChange,
  onDragStateChange,
  onDragMove,
}) {
  const dragX = React.useRef(new Animated.Value(0)).current;
  const dragY = React.useRef(new Animated.Value(0)).current;
  const longPressTimerRef = React.useRef(null);
  const dragActiveRef = React.useRef(false);
  const hasMoved = React.useRef(false);
  // Records the board's scroll offset when drag started, so we can factor it
  // into the drop-column calculation when the board auto-scrolled during drag.
  const dragStartScrollXRef = React.useRef(0);
  const [dragging, setDragging] = React.useState(false);
  const [targetColumn, setTargetColumn] = React.useState(null);

  const status = taskStatus(task);
  const column = columns.find((c) => c.key === status) || columns[0];
  const accent = task.list_color || task.project_color || column.color;
  const due = formatDue(task.due_date);

  function clearLongPressTimer() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function activateDrag() {
    if (dragActiveRef.current) return;
    dragActiveRef.current = true;
    hasMoved.current = false;
    dragStartScrollXRef.current = scrollXRef?.current ?? 0;
    dragX.setValue(0);
    dragY.setValue(0);
    setDragging(true);
    setTargetColumn(null);
    onDragStateChange?.(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }

  function resetDrag() {
    clearLongPressTimer();
    dragActiveRef.current = false;
    hasMoved.current = false;
    setDragging(false);
    setTargetColumn(null);
    onDragStateChange?.(false);
    Animated.spring(dragX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 7 }).start();
    Animated.spring(dragY, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 7 }).start();
  }

  function computeTargetColumn(gestureDx) {
    // When the board auto-scrolls during a drag, the columns shift under the
    // card. We compensate by adding the scroll delta to the finger's dx so the
    // drop column reflects what the user actually sees on screen.
    const scrollDelta = (scrollXRef?.current ?? 0) - dragStartScrollXRef.current;
    const effectiveDx = gestureDx + scrollDelta;
    const step = Math.round(effectiveDx / SNAP_THRESHOLD);
    const nextIndex = clamp(columnIndex + step, 0, columns.length - 1);
    return columns[nextIndex];
  }

  function releaseDrag(gesture) {
    clearLongPressTimer();
    const wasDragging = dragActiveRef.current;
    const wasJustTap  = !hasMoved.current && !wasDragging;
    const target      = wasDragging ? computeTargetColumn(gesture.dx) : null;
    const shouldMove  = wasDragging && hasMoved.current && target && target.key !== status;

    resetDrag();

    if (wasJustTap) {
      onPress?.();
    } else if (shouldMove) {
      onStatusChange?.(target.key);
    }
  }

  const panHandlers = React.useMemo(() => PanResponder.create({
    // Bubble phase — inner TouchableOpacity children win during their own touches
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => dragActiveRef.current,

    onPanResponderGrant: () => {
      hasMoved.current = false;
      dragX.setValue(0);
      dragY.setValue(0);
      clearLongPressTimer();
      longPressTimerRef.current = setTimeout(activateDrag, LONG_PRESS_MS);
    },

    onPanResponderMove: (_, gesture) => {
      if (Math.abs(gesture.dx) > 5 || Math.abs(gesture.dy) > 5) {
        hasMoved.current = true;
      }

      if (!dragActiveRef.current) {
        // If the finger moves a lot before long-press fires, cancel it
        if (Math.abs(gesture.dx) > 12 || Math.abs(gesture.dy) > 12) {
          clearLongPressTimer();
        }
        return;
      }

      // Animate card to follow finger
      dragX.setValue(gesture.dx);
      dragY.setValue(gesture.dy);

      // Notify board of finger position so it can edge-scroll
      onDragMove?.(gesture.moveX);

      // Update the drop-column preview badge
      const target = computeTargetColumn(gesture.dx);
      setTargetColumn(target?.key !== status ? target : null);
    },

    onPanResponderRelease: (_, gesture) => {
      releaseDrag(gesture);
    },

    // Never yield the responder — prevents the horizontal ScrollView from
    // stealing the gesture before the long-press fires.
    // Users scroll the board by touching column headers or empty gaps.
    onPanResponderTerminationRequest: () => false,

    onPanResponderTerminate: () => {
      resetDrag();
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }).panHandlers, [columnIndex, columns, dragX, dragY, onPress, onStatusChange, status]);

  React.useEffect(() => () => clearLongPressTimer(), []);

  const meta = [
    showList && task.list_title ? task.list_title : null,
    due,
    `${task.target_pomodoros || 1} block${(task.target_pomodoros || 1) === 1 ? '' : 's'}`,
  ].filter(Boolean).join(' · ');

  return (
    // panHandlers on ONLY the outer Animated.View — never on nested views
    <Animated.View
      {...panHandlers}
      style={[
        styles.card,
        {
          backgroundColor: C.card,
          borderColor: dragging ? accent : C.border,
          transform: [
            { translateX: dragX },
            { translateY: dragY },
            { scale: dragging ? 1.03 : 1 },
          ],
        },
        dragging && styles.draggingCard,
      ]}
    >
      {dragging && (
        <View style={[styles.dropBadge, { backgroundColor: `${(targetColumn || column).color}18` }]}>
          <Ionicons
            name={(targetColumn || column).icon}
            size={11}
            color={(targetColumn || column).color}
            style={{ marginRight: 4 }}
          />
          <Text style={[styles.dropText, { color: (targetColumn || column).color }]}>
            {targetColumn ? `→ ${targetColumn.label}` : 'Drag left or right'}
          </Text>
        </View>
      )}
      <View style={styles.cardPress}>
        <View style={styles.cardMain}>
          <View style={[styles.targetIcon, { borderColor: accent }]}>
            <Ionicons name={status === 'done' ? 'checkmark' : 'ellipse-outline'} size={13} color={accent} />
          </View>
          <View style={styles.cardBody}>
            <Text
              style={[styles.cardTitle, { color: status === 'done' ? C.textSecondary : C.text }, status === 'done' && styles.doneTitle]}
              numberOfLines={3}
            >
              {task.title}
            </Text>
            {!!task.notes && (
              <Text style={[styles.notes, { color: C.textSecondary }]} numberOfLines={2}>{task.notes}</Text>
            )}
            {!!meta && (
              <Text style={[styles.meta, { color: due === 'overdue' ? C.danger : C.textSecondary }]} numberOfLines={1}>
                {meta}
              </Text>
            )}
          </View>
        </View>
        {/* TouchableOpacity wins in bubble phase before outer PanResponder */}
        <TouchableOpacity
          style={[styles.moreBtn, { backgroundColor: C.background }]}
          onPress={onOpenActions}
          hitSlop={8}
        >
          <Ionicons name="ellipsis-horizontal" size={16} color={C.textSecondary} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  board: { gap: 14, paddingVertical: 4, paddingRight: 16 },
  column: {
    borderRadius: 13,
    borderWidth: 1,
    padding: 10,
    minHeight: 384,
  },
  columnHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  statusPill: {
    maxWidth: 214,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusText: { fontSize: 13, lineHeight: 17, fontWeight: '800' },
  count: { fontSize: 13, fontWeight: '800' },
  columnBody: { gap: 8 },
  empty: { borderWidth: 1, borderRadius: 10, padding: 14, alignItems: 'center' },
  emptyText: { fontSize: 12, fontWeight: '700' },
  addCard: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  addText: { fontSize: 14, fontWeight: '800' },
  card: {
    borderRadius: 11,
    borderWidth: 1,
    shadowColor: '#111827',
    shadowOpacity: 0.035,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  draggingCard: {
    zIndex: 20,
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  dropBadge: {
    margin: 10,
    marginBottom: 0,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropText: { fontSize: 11, fontWeight: '900' },
  cardPress: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12 },
  cardMain: { flex: 1, flexDirection: 'row', gap: 10 },
  targetIcon: { width: 22, height: 22, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  cardBody: { flex: 1, gap: 5 },
  cardTitle: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
  doneTitle: { textDecorationLine: 'line-through', opacity: 0.76 },
  notes: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
  meta: { fontSize: 11, lineHeight: 15, fontWeight: '700' },
  moreBtn: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
