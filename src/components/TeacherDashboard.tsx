import React, { useEffect, useRef, useState } from 'react';
import type { Student, RideReservation, TicketPurchase, RideType } from '../types';
import { getLocalDateString } from '../services/api';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  Car,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus,
  Ticket,
  UserPlus,
  Pencil,
  Phone,
  ExternalLink,
  ChevronRight,
  Filter
} from 'lucide-react';

interface TeacherDashboardProps {
  isDemo: boolean;
  students: Student[];
  rides: RideReservation[];
  purchases?: TicketPurchase[];
  purchasesError?: string;
  onCompleteRide: (rideId: string) => Promise<void>;
  onCancelRide: (rideId: string) => Promise<void>;
  onOpenAddRide: (studentId?: string) => void;
  onOpenAddTicket: (studentId?: string) => void;
  onOpenAddStudent: () => void;
  onOpenEditStudent?: (student: Student) => void;
  reviewOnly?: boolean;
}

// @trace CODE-12 REQ-12
export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  isDemo,
  students,
  rides,
  purchases = [],
  purchasesError = '',
  onCompleteRide,
  onCancelRide,
  onOpenAddRide,
  onOpenAddTicket,
  onOpenAddStudent,
  onOpenEditStudent,
  reviewOnly = false,
}) => {
  const safeStudents = Array.isArray(students) ? students : [];
  const safeRides = Array.isArray(rides) ? rides : [];
  const safePurchases = Array.isArray(purchases) ? purchases : [];

  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [studentFilter, setStudentFilter] = useState<'all' | 'low'>('all');
  const [purchaseStudentFilter, setPurchaseStudentFilter] = useState<string>('all');
  const [completionError, setCompletionError] = useState('');
  const [cancelRideId, setCancelRideId] = useState<string | null>(null);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const mountedRef = useRef(true);
  const cancellationInFlight = useRef(false);
  const inFlightCompletions = useRef(new Set<string>());
  const cancelDialogRef = useRef<HTMLDivElement>(null);
  const cancelBackButtonRef = useRef<HTMLButtonElement>(null);
  const cancelTarget = safeRides.find(ride => ride.id === cancelRideId && ride.status === 'scheduled');
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (cancelRideId && !cancelTarget && !cancellationInFlight.current) {
      setCancelRideId(null);
      setCancelError('');
    }
  }, [cancelRideId, cancelTarget, cancelPending]);
  const openCancelDialog = (rideId: string) => {
    if (cancellationInFlight.current || inFlightCompletions.current.has(rideId)) return;
    setCancelError('');
    setCancelRideId(rideId);
  };
  const dismissCancellation = () => {
    if (cancellationInFlight.current) return;
    setCancelError('');
    setCancelRideId(null);
  };
  useModalDialog({
    isOpen: Boolean(cancelTarget),
    onClose: dismissCancellation,
    isDismissDisabled: cancelPending,
    dialogRef: cancelDialogRef,
    initialFocusRef: cancelBackButtonRef,
  });
  const confirmCancellation = async () => {
    if (!cancelTarget || cancellationInFlight.current || inFlightCompletions.current.has(cancelTarget.id)) return;
    const targetId = cancelTarget.id;
    cancellationInFlight.current = true;
    setCancelPending(true);
    setCancelError('');
    try {
      await onCancelRide(targetId);
      if (mountedRef.current) {
        setCancelRideId(null);
      }
    } catch (error) {
      if (mountedRef.current) {
        setCancelError(error instanceof Error ? error.message : 'キャンセルできませんでした');
      }
    } finally {
      cancellationInFlight.current = false;
      if (mountedRef.current) {
        setCancelPending(false);
      }
    }
  };
  const [pendingRideIds, setPendingRideIds] = useState<ReadonlySet<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'today' | 'allRides' | 'students' | 'purchases'>(() => reviewOnly ? 'allRides' : 'today');

  // 予約日と同じ端末の暦日を使用し、画面を開いたままでも翌日に切り替える。
  const [todayStr, setTodayStr] = useState(() => getLocalDateString());
  useEffect(() => {
    let timer: number;
    const syncDate = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setTodayStr(getLocalDateString(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(syncDate, midnight.getTime() - now.getTime());
    };
    syncDate();
    document.addEventListener('visibilitychange', syncDate);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', syncDate);
    };
  }, []);
  const todayRides = safeRides
    .filter((r) => r.rideDate === todayStr)
    .sort((a, b) => a.rideTime.localeCompare(b.rideTime) || a.id.localeCompare(b.id));
  const todayPendingRides = todayRides.filter((r) => r.status === 'scheduled');
  const todayCompletedRides = todayRides.filter((r) => r.status === 'completed');

  // チケット残少・ゼロの生徒
  const lowTicketStudents = safeStudents.filter((s) => s.ticketBalance <= 2);
  const displayedStudents = studentFilter === 'low' ? lowTicketStudents : safeStudents;

  // フィルタ済み送迎
  const filteredRides = safeRides
    .filter((r) => {
      if (filterStatus === 'all') return true;
      return r.status === filterStatus;
    })
    .sort((a, b) => b.rideDate.localeCompare(a.rideDate)
      || b.rideTime.localeCompare(a.rideTime)
      || b.id.localeCompare(a.id));

  const filteredPurchases = safePurchases
    .filter((p) => purchaseStudentFilter === 'all' || p.studentId === purchaseStudentFilter)
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.id.localeCompare(a.id));
  const totalPurchaseTickets = filteredPurchases.reduce((sum, p) => sum + p.ticketCount, 0);
  const totalPurchaseAmount = filteredPurchases.reduce((sum, p) => sum + p.amount, 0);

  const getRideTypeLabel = (type: RideType) => {
    switch (type) {
      case 'pickup':
        return { text: 'お迎え', color: 'bg-blue-100 text-blue-700 border-blue-200', consume: 1 };
      case 'dropoff':
        return { text: '送り', color: 'bg-indigo-100 text-indigo-700 border-indigo-200', consume: 1 };
      case 'roundtrip':
        return { text: '往復', color: 'bg-purple-100 text-purple-700 border-purple-200', consume: 2 };
    }
  };

  const completionLabel = (ride: RideReservation) => {
    const { text, consume } = getRideTypeLabel(ride.rideType);
    const action = pendingRideIds.has(ride.id) ? '完了処理中' : `送迎完了（${consume}回消費）`;
    return `${action} ${ride.studentName} ${ride.rideDate} ${ride.rideTime} ${text}`;
  };

  const completeRide = async (ride: RideReservation) => {
    const inFlight = inFlightCompletions.current;
    if (inFlight.has(ride.id) || cancellationInFlight.current) return;
    inFlight.add(ride.id);
    setPendingRideIds(new Set(inFlight));
    setCompletionError('');
    try {
      await onCompleteRide(ride.id);
    } catch (error) {
      if (mountedRef.current) {
        const reason = error instanceof Error ? error.message : '完了処理できませんでした';
        setCompletionError(`${ride.studentName}（${ride.rideDate} ${ride.rideTime}）: ${reason}`);
      }
    } finally {
      inFlight.delete(ride.id);
      if (mountedRef.current) {
        setPendingRideIds(new Set(inFlight));
      }
    }
  };

  const selectTab = (tab: 'today' | 'allRides' | 'students' | 'purchases', nextStudentFilter?: 'all' | 'low') => {
    setCompletionError('');
    setActiveTab(tab);
    if (nextStudentFilter) {
      setStudentFilter(nextStudentFilter);
    } else if (tab === 'students') {
      setStudentFilter('all');
    }
  };

  return (
    <div className="space-y-6">
      {completionError && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <span>{completionError}</span>
          <button
            type="button"
            aria-label="エラーを閉じる"
            onClick={() => setCompletionError('')}
            className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            閉じる
          </button>
        </div>
      )}
      {/* 管理者バナー */}
      <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3.5 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
          <span className="bg-emerald-700 text-white text-[10px] font-black px-2 py-0.5 rounded-md">{reviewOnly ? '検証専用画面' : '管理者画面'}</span>
          <span>{reviewOnly ? '指定した架空生徒の送迎・チケットだけを確認できます' : 'Mauro・Brenda 先生用管理ダッシュボード'}</span>
        </div>
        <p className="text-xs text-emerald-700 font-medium">
          ※完全予約制対応：送迎完了時に「送迎完了」を押すと片道1枚（往復は2枚）が自動消化されます
        </p>
      </div>

      {/* 上部サマリーカード */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => selectTab('today')}
          className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between cursor-pointer hover:border-emerald-300 transition-colors text-left w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <div>
            <p className="text-xs font-semibold text-slate-500">本日の送迎</p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-black text-slate-800">
                {todayPendingRides.length} <span className="text-sm font-normal text-slate-500">件 予定</span>
              </span>
              {todayCompletedRides.length > 0 && (
                <span className="text-xs text-emerald-700 font-medium">({todayCompletedRides.length}件 完了)</span>
              )}
            </div>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
            <Car aria-hidden="true" className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectTab('students', 'low')}
          className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between cursor-pointer hover:border-amber-300 transition-colors text-left w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          <div>
            <p className="text-xs font-semibold text-slate-500">チケット残り2枚以下</p>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                className={`text-2xl font-black ${
                  lowTicketStudents.length > 0 ? 'text-amber-700' : 'text-slate-800'
                }`}
              >
                {lowTicketStudents.length} <span className="text-sm font-normal text-slate-500">名</span>
              </span>
            </div>
          </div>
          <div
            className={`p-3 rounded-xl ${
              lowTicketStudents.length > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-50 text-slate-400'
            }`}
          >
            <AlertTriangle aria-hidden="true" className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectTab('students', 'all')}
          className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between cursor-pointer hover:border-blue-300 transition-colors text-left w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <div>
            <p className="text-xs font-semibold text-slate-500">登録生徒数</p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-black text-slate-800">
                {safeStudents.length} <span className="text-sm font-normal text-slate-500">名</span>
              </span>
            </div>
          </div>
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
            <UserPlus aria-hidden="true" className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* サブナビゲーション & アクションボタン */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 bg-slate-200/70 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            aria-pressed={activeTab === 'today'}
            onClick={() => selectTab('today')}
            className={`px-3 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeTab === 'today' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            本日の送迎 ({todayRides.length})
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'allRides'}
            onClick={() => selectTab('allRides')}
            className={`px-3 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeTab === 'allRides' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            送迎スケジュール一覧 ({safeRides.length})
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'students'}
            onClick={() => selectTab('students')}
            className={`px-3 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeTab === 'students' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            生徒・チケット管理 ({safeStudents.length})
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'purchases'}
            onClick={() => selectTab('purchases')}
            className={`px-3 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeTab === 'purchases' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            購入履歴 ({safePurchases.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAddRide()}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            送迎予定を追加
          </button>
          <button
            type="button"
            onClick={() => onOpenAddTicket()}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Ticket aria-hidden="true" className="w-4 h-4 text-emerald-600" />
            チケット追加
          </button>
        </div>
      </div>

      {/* タブ1: 本日の送迎 */}
      {activeTab === 'today' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Calendar aria-hidden="true" className="w-4 h-4 text-emerald-600" />
              本日（{todayStr}）の送迎予定
            </h2>
            <span className="text-xs text-slate-600">{isDemo ? 'デモの予定はこのブラウザ内にだけ保存されます' : 'Googleカレンダー・シートと自動同期'}</span>
          </div>

          {todayRides.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <Car aria-hidden="true" className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-600">本日の送迎予定はありません</p>
              <p className="text-xs text-slate-600 mt-1">
                右上の「送迎予定を追加」ボタンから急な送迎もすぐに追加できます。
              </p>
              <button
                type="button"
                onClick={() => onOpenAddRide()}
                className="mt-4 inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-4 py-2 rounded-xl text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <Plus aria-hidden="true" className="w-4 h-4" />
                送迎予定を登録する
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {todayRides.map((ride) => {
                const typeInfo = getRideTypeLabel(ride.rideType);
                const student = safeStudents.find((s) => s.id === ride.studentId);
                const isScheduled = ride.status === 'scheduled';
                const isCompleted = ride.status === 'completed';

                return (
                  <div
                    key={ride.id}
                    className={`bg-white rounded-2xl border p-4 shadow-sm transition-all ${
                      isCompleted ? 'border-slate-200 bg-slate-50/60 opacity-80' : 'border-emerald-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black text-slate-800 flex items-center gap-1">
                          <Clock aria-hidden="true" className="w-4 h-4 text-emerald-600" />
                          {ride.rideTime}
                        </span>
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${typeInfo.color}`}>
                          {typeInfo.text}
                        </span>
                      </div>
                      <div>
                        {isCompleted && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded-full">
                            <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" /> 送迎完了 (-{typeInfo.consume}回消化済)
                          </span>
                        )}
                        {ride.status === 'cancelled' && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-slate-200 px-2.5 py-1 rounded-full">
                            <XCircle aria-hidden="true" className="w-3.5 h-3.5" /> キャンセル
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mb-3">
                      <h3 className="font-bold text-slate-800 text-base">{ride.studentName}</h3>
                      {student && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          保護者: {student.parentName}（残チケット:{' '}
                          <span
                            className={`font-bold ${
                              student.ticketBalance <= 2 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {student.ticketBalance}枚
                          </span>
                          ）
                        </p>
                      )}
                    </div>

                    <div className="bg-slate-50 rounded-xl p-2.5 space-y-1.5 text-xs text-slate-600 mb-3 border border-slate-100">
                      <div className="flex items-start gap-1.5">
                        <MapPin aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="break-all">{ride.pickupLocation}</span>
                      </div>
                      {student?.pickupNote && (
                        <div className="text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-lg px-2 py-1 text-[11px] font-medium [overflow-wrap:anywhere]">
                          📌 送迎メモ: {student.pickupNote}
                        </div>
                      )}
                      {ride.note && (
                        <div className="text-slate-600 border-t border-slate-200/60 pt-1 text-[11px] [overflow-wrap:anywhere]">
                          💬 メモ: {ride.note}
                        </div>
                      )}
                    </div>

                    {/* アクションボタン */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          ride.pickupLocation
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${ride.studentName || student?.name || ''} の送迎先をGoogleマップで開く`}
                        className="text-xs text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 font-medium rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <MapPin aria-hidden="true" className="w-3.5 h-3.5" />
                        地図アプリ
                        <ExternalLink aria-hidden="true" className="w-3 h-3" />
                      </a>

                      {isScheduled && (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openCancelDialog(ride.id)}
                            disabled={pendingRideIds.has(ride.id) || cancelPending}
                            aria-busy={cancelPending && cancelRideId === ride.id}
                            aria-label={`${ride.studentName || student?.name || ''} ${ride.rideDate} ${ride.rideTime} ${typeInfo.text} の予約を取消`}
                            className="text-xs text-rose-700 border border-rose-300 bg-rose-50/60 hover:bg-rose-50 py-2 px-3 rounded-xl font-bold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => completeRide(ride)}
                            disabled={pendingRideIds.has(ride.id) || cancelPending}
                            aria-busy={pendingRideIds.has(ride.id)}
                            aria-label={completionLabel(ride)}
                            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs py-2 px-3.5 rounded-xl shadow-sm inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                          >
                            <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
                            {pendingRideIds.has(ride.id) ? '完了処理中' : `送迎完了（${typeInfo.consume}回消費）`}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* タブ2: 送迎スケジュール全件一覧 */}
      {activeTab === 'allRides' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-800">全送迎スケジュール・履歴</h2>

            {/* ステータスフィルター */}
            <div className="flex items-center gap-2">
              <Filter aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="ステータスで絞り込み"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <option value="all">すべてのステータス</option>
                <option value="scheduled">予定中のみ</option>
                <option value="completed">完了済みのみ</option>
                <option value="cancelled">キャンセルのみ</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            {/* スマホ縦（md未満）は各行をカード表示にして横スクロールなしで全項目を読めるようにする */}
            <div className="md:overflow-x-auto">
              <table aria-label="全送迎スケジュール一覧" className="block md:table w-full text-left text-xs">
                <thead className="hidden md:table-header-group bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th scope="col" className="py-3 px-4">日時</th>
                    <th scope="col" className="py-3 px-4">生徒名</th>
                    <th scope="col" className="py-3 px-4">区分</th>
                    <th scope="col" className="py-3 px-4">送迎場所</th>
                    <th scope="col" className="py-3 px-4">予約者</th>
                    <th scope="col" className="py-3 px-4">ステータス</th>
                    <th scope="col" className="py-3 px-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="block md:table-row-group divide-y divide-slate-100">
                  {filteredRides.length === 0 ? (
                    <tr className="block md:table-row">
                      <td colSpan={7} className="block md:table-cell py-8 text-center text-slate-600">
                        該当する送迎データはありません
                      </td>
                    </tr>
                  ) : (
                    filteredRides.map((ride) => {
                      const typeInfo = getRideTypeLabel(ride.rideType);
                      return (
                        <tr key={ride.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-4 py-3 md:table-row md:p-0 hover:bg-slate-50/80 transition-colors">
                          <td className="order-1 md:py-3 md:px-4 text-sm md:text-xs font-semibold text-slate-800 whitespace-nowrap">
                            {ride.rideDate} {ride.rideTime}
                          </td>
                          <td className="order-4 basis-full md:py-3 md:px-4 text-sm md:text-xs font-bold text-slate-900 [overflow-wrap:anywhere] md:whitespace-nowrap">
                            {ride.studentName}
                          </td>
                          <td className="order-2 md:py-3 md:px-4 whitespace-nowrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${typeInfo.color}`}>
                              {typeInfo.text}
                            </span>
                          </td>
                          <td className="order-5 basis-full md:py-3 md:px-4 text-slate-600 md:max-w-xs">
                            <div className="[overflow-wrap:anywhere]">{ride.pickupLocation}</div>
                            {ride.note && (
                              <div className="mt-0.5 text-[11px] text-slate-600 [overflow-wrap:anywhere]">
                                💬 {ride.note}
                              </div>
                            )}
                          </td>
                          <td className="order-6 basis-full md:py-3 md:px-4 text-slate-500 whitespace-nowrap">
                            {ride.reservedBy === 'parent' ? '保護者予約' : '先生登録'}
                          </td>
                          <td className="order-3 md:py-3 md:px-4 whitespace-nowrap">
                            {ride.status === 'scheduled' && (
                              <span className="text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full font-bold text-[11px]">
                                予定中
                              </span>
                            )}
                            {ride.status === 'completed' && (
                              <div className="inline-flex flex-col gap-0.5">
                                <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-bold text-[11px] w-fit">
                                  完了済 (-{typeInfo.consume}回)
                                </span>
                                {ride.completedAt && (
                                  <span className="text-[10px] text-slate-600">{ride.completedAt}</span>
                                )}
                              </div>
                            )}
                            {ride.status === 'cancelled' && (
                              <span className="text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full font-medium text-[11px]">
                                取消
                              </span>
                            )}
                          </td>
                          <td className={`order-7 md:py-3 md:px-4 md:text-right whitespace-nowrap ${ride.status === 'scheduled' ? 'basis-full pt-1 md:pt-3' : 'hidden md:table-cell'}`}>
                            {ride.status === 'scheduled' && (
                              <div className="flex items-center justify-start md:justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => completeRide(ride)}
                                  disabled={pendingRideIds.has(ride.id) || cancelPending}
                                  aria-busy={pendingRideIds.has(ride.id)}
                                  aria-label={completionLabel(ride)}
                                  className="text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2 px-5 md:py-1 md:px-2.5 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                >
                                  {pendingRideIds.has(ride.id) ? '完了処理中' : '完了'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCancelDialog(ride.id)}
                                  disabled={pendingRideIds.has(ride.id) || cancelPending}
                                  aria-busy={cancelPending && cancelRideId === ride.id}
                                  aria-label={`${ride.studentName || ''} ${ride.rideDate} ${ride.rideTime} ${typeInfo.text} の予約を取消`}
                                  className="text-xs text-rose-700 hover:bg-rose-50 py-2 px-3 md:py-1 md:px-2 rounded-lg font-bold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                >
                                  取消
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget && !cancelPending) dismissCancellation(); }}
        >
          <div
            ref={cancelDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-cancel-heading"
            aria-describedby="admin-cancel-details admin-cancel-effect"
            tabIndex={-1}
            className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white text-slate-900 p-5 shadow-xl"
          >
            <h2 id="admin-cancel-heading" className="text-lg font-bold">予約取消の確認</h2>
            <div id="admin-cancel-details" className="mt-3 space-y-1 [overflow-wrap:anywhere]">
              <p className="font-semibold">{cancelTarget.studentName}</p>
              <p>{cancelTarget.rideDate} {cancelTarget.rideTime}・{getRideTypeLabel(cancelTarget.rideType).text}</p>
              <p>送迎先: {cancelTarget.pickupLocation}</p>
              {cancelTarget.note && <p>備考: {cancelTarget.note}</p>}
            </div>
            <p id="admin-cancel-effect" className="mt-3 text-sm text-slate-700">{isDemo ? 'このブラウザ内のデモ予約を取り消します。教室の予定は変わりません。' : '台帳の予約を取消にし、対応するカレンダーの予定を削除します。'}</p>
            {cancelError && (
              <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-800">{cancelError}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button ref={cancelBackButtonRef} type="button" disabled={cancelPending} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500" onClick={dismissCancellation}>戻る</button>
              <button type="button" disabled={cancelPending} aria-busy={cancelPending} className="rounded-lg bg-rose-700 hover:bg-rose-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500" onClick={() => void confirmCancellation()}>{cancelPending ? '取消処理中…' : '取消を確定'}</button>
            </div>
          </div>
        </div>
      )}

      {/* タブ3: 生徒台帳＆チケット管理 */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-800">生徒台帳・チケット残数状況</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="チケット残数で絞り込み" className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  aria-pressed={studentFilter === 'all'}
                  onClick={() => setStudentFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    studentFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  全員 ({safeStudents.length})
                </button>
                <button
                  type="button"
                  aria-pressed={studentFilter === 'low'}
                  onClick={() => setStudentFilter('low')}
                  className={`px-2.5 py-1 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    studentFilter === 'low' ? 'bg-white text-amber-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  残り2枚以下のみ ({lowTicketStudents.length})
                </button>
              </div>
              {!reviewOnly && <button
                type="button"
                onClick={onOpenAddStudent}
                className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <UserPlus aria-hidden="true" className="w-3.5 h-3.5" />
                新規生徒を登録
              </button>}
            </div>
          </div>

          {safeStudents.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">登録されている生徒はまだいません。</div>
          ) : displayedStudents.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700">チケット残り2枚以下の生徒はいません。</p>
              <button
                type="button"
                onClick={() => setStudentFilter('all')}
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                全員を表示
              </button>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {displayedStudents.map((student) => {
              const isZero = student.ticketBalance === 0;
              // Same threshold as the "チケット残り2枚以下" summary card and the booking form.
              const isLow = student.ticketBalance > 0 && student.ticketBalance <= 2;

              return (
                <div
                  key={student.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <span className="text-[10px] font-mono text-slate-600 font-semibold">{student.id}</span>
                        <h3 className="font-bold text-slate-900 text-base">{student.name}</h3>
                        <p className="text-xs text-slate-500">保護者: {student.parentName || '未設定'}</p>
                      </div>

                      {/* チケット残数バッジ */}
                      <div className="text-right">
                        <span
                          className={`text-xl font-black px-2.5 py-1 rounded-xl inline-block ${
                            isZero
                              ? 'bg-rose-100 text-rose-700'
                              : isLow
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {student.ticketBalance}
                          <span className="text-xs font-normal ml-0.5">回</span>
                        </span>
                        {isZero && <p className="text-[10px] font-bold text-rose-600 mt-0.5">チケット切れ</p>}
                        {isLow && <p className="text-[10px] font-bold text-amber-700 mt-0.5">残り{student.ticketBalance}回</p>}
                      </div>
                    </div>

                    <div className="space-y-1 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 mt-2 mb-3">
                      <div className="flex items-center gap-1 text-slate-600">
                        <Phone aria-hidden="true" className="w-3 h-3 text-slate-400" />
                        {student.phone ? (
                          <a href={`tel:${student.phone}`} className="hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                            {student.phone}
                          </a>
                        ) : (
                          <span>電話番号未登録</span>
                        )}
                      </div>
                      <div className="flex items-start gap-1">
                        <MapPin aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="[overflow-wrap:anywhere]">{student.address}</span>
                      </div>
                      {student.pickupNote && (
                        <div className="border-t border-slate-200/70 pt-1 text-[11px] text-slate-700 [overflow-wrap:anywhere]">
                          📌 送迎メモ: {student.pickupNote}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAddTicket(student.id)}
                      className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs inline-flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    >
                      <Ticket aria-hidden="true" className="w-3.5 h-3.5" />
                      チケット追加
                    </button>
                    {!reviewOnly && onOpenEditStudent && (
                      <button
                        type="button"
                        aria-label={`${student.name} の生徒情報を編集`}
                        onClick={() => onOpenEditStudent(student)}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                        編集
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenAddRide(student.id)}
                      className="py-1.5 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
                    >
                      予約登録
                      <ChevronRight aria-hidden="true" className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* タブ4: チケット購入履歴 */}
      {activeTab === 'purchases' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-800">チケット購入履歴</h2>

            <div className="flex items-center gap-2">
              <Filter aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="生徒で絞り込み"
                value={purchaseStudentFilter}
                onChange={(e) => setPurchaseStudentFilter(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <option value="all">すべての生徒</option>
                {safeStudents.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {purchasesError ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {purchasesError}
            </p>
          ) : (
            <>
              <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center gap-4 shadow-sm">
                <span>
                  対象: <strong className="text-slate-900">{filteredPurchases.length} 件</strong>
                </span>
                <span>
                  合計追加枚数: <strong className="text-emerald-800">+{totalPurchaseTickets}回</strong>
                </span>
                <span>
                  合計金額: <strong className="text-slate-900">¥{totalPurchaseAmount.toLocaleString('ja-JP')}</strong>
                </span>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table aria-label="チケット購入履歴一覧" className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th scope="col" className="py-3 px-4 whitespace-nowrap">購入日</th>
                        <th scope="col" className="py-3 px-4 whitespace-nowrap">生徒名</th>
                        <th scope="col" className="py-3 px-4 whitespace-nowrap">追加枚数</th>
                        <th scope="col" className="py-3 px-4 whitespace-nowrap">金額</th>
                        <th scope="col" className="py-3 px-4 whitespace-nowrap">備考</th>
                      </tr>
                    </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPurchases.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-600">
                          該当する購入履歴はありません
                        </td>
                      </tr>
                    ) : (
                      filteredPurchases.map((purchase) => (
                        <tr key={purchase.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                            {purchase.purchaseDate}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                            {purchase.studentName || purchase.studentId}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-bold text-[11px]">
                              +{purchase.ticketCount}回
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700 whitespace-nowrap">
                            ¥{purchase.amount.toLocaleString('ja-JP')}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-xs">
                            <div className="[overflow-wrap:anywhere]">{purchase.note || '—'}</div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
