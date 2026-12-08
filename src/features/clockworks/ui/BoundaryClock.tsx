import { seconds } from '../../../shared/clock';
import type { BoundaryEvent, Level, QueuedCommand, World } from '../../../shared/document';
import {
  actionLabel,
  isZoneOpportunity,
  nextOpportunityTick,
  sideLabel,
  zoneAtPoint,
  zoneClock,
} from '../../../shared/clockwork';
import { beaconTelemetry } from '../../mechanisms/model/telemetry';

const kindText: Record<BoundaryEvent['kind'], string> = {
  queued: '排队',
  executed: '执行',
  lost: '失去资格',
};

export function BoundaryClock({ level, world, active, pending }: {
  level: Level;
  world: World;
  active: number;
  pending: QueuedCommand | null;
}) {
  const nextTick = world.tick + 1;
  const blueNextDue = isZoneOpportunity('blue', nextTick);
  const blueWindow = nextOpportunityTick('blue', world.tick);
  const actor = world.actors[active - 1];
  const pendingZone = actor ? zoneAtPoint(level, actor.position) : null;
  const events = [...world.boundaryEvents]
    .sort((a, b) => a.tick - b.tick || a.id - b.id)
    .slice(-24)
    .reverse();

  return <section className="boundary-clock" aria-labelledby="boundary-clock-title" data-testid="boundary-clock">
    <header className="boundary-clock-head">
      <div>
        <h2 id="boundary-clock-title">快慢区边界时钟</h2>
        <p>跨界动作按出发区窗口判定；到达后从目标区下一窗口接续。盒侧同拍取用时，等待更久者优先，等待等长则录制轮次更早者优先。</p>
      </div>
      <div className="boundary-beacon" data-testid="boundary-box-status">
        <span className="box-icon" aria-hidden="true">盒</span>
        <div><small>共用交接盒 / 信标</small><strong>{beaconTelemetry(world, active)}</strong></div>
      </div>
    </header>

    <div className="zone-clock-cards">
      <ZoneCard
        side="blue"
        dueNext={blueNextDue}
        nextWindow={blueWindow}
        currentTick={world.tick}
      />
      <div className="boundary-flow" aria-hidden="true">
        <span className="boundary-flow-line" />
        <span className="boundary-flow-label">界盒 {level.boundaryBox.x},{level.boundaryBox.y}</span>
      </div>
      <ZoneCard side="red" dueNext nextWindow={nextTick} currentTick={world.tick} />
    </div>

    {pending && <div className="pending-strip" data-testid="pending-command">
      <span className={`pending-dot ${pendingZone ?? 'blue'}`} />
      <span>
        轮次 {active} 的唯一排队指令：<b>{actionLabel(pending.action)}</b>
        （第 {pending.queuedTick} 拍入队{ pendingZone === 'blue' && pending.action !== 'interact'
          ? `，蓝区下一窗口第 ${nextOpportunityTick('blue', world.tick)} 拍`
          : '，下一模拟拍处理'}）
      </span>
    </div>}

    <ol className="boundary-event-log" data-testid="boundary-events" aria-label="边界指令时刻记录">
      {events.length === 0 && <li className="boundary-event-empty">
        还没有边界指令。按方向键或点击地板排队移动；在交接盒旁按 E 取用/放入信标。
      </li>}
      {events.map(event => <BoundaryEventRow key={event.id} event={event} />)}
    </ol>
  </section>;
}

function ZoneCard({ side, dueNext, nextWindow, currentTick }: {
  side: 'blue' | 'red';
  dueNext: boolean;
  nextWindow: number;
  currentTick: number;
}) {
  const clock = zoneClock[side];
  return <div className={`zone-clock-card zone-${side} ${dueNext ? 'window-open' : 'window-wait'}`}
    data-testid={`zone-clock-${side}`} data-opportunity={dueNext}>
    <div className="zone-card-title"><span className="zone-dot" />{clock.name}<em>{clock.period === 2 ? '×2 拍' : '每拍'}</em></div>
    <p>{clock.cadence}</p>
    <div className="zone-window">
      <span>当前第 {currentTick} 拍</span>
      <strong>{dueNext ? `下一拍第 ${nextWindow} 拍可执行` : `下一窗口第 ${nextWindow} 拍`}</strong>
      <time>{seconds(nextWindow)} s</time>
    </div>
  </div>;
}

function BoundaryEventRow({ event }: { event: BoundaryEvent }) {
  return <li className={`boundary-event event-${event.kind}`} data-testid="boundary-event"
    data-kind={event.kind} data-tick={event.tick} data-actor={event.actorId}>
    <time className="event-time"><b>第 {event.tick} 拍</b><span>{seconds(event.tick)}s</span></time>
    <span className={`event-side side-${event.side}`}>{sideLabel(event.side)} · R{event.round}</span>
    <span className={`event-kind kind-${event.kind}`}>{kindText[event.kind]}</span>
    <div className="event-body">
      <strong>{event.title} · {actionLabel(event.action)}</strong>
      <p>{event.detail}</p>
    </div>
  </li>;
}
