import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  BookState,
  Bootstrap,
  ChangeEvent,
  ChangeNotice,
  ExpenseEntry,
  SaleEntry,
} from '../shared/types';
import {
  ApiError,
  createBook,
  createExpense,
  createSale,
  deleteExpense,
  deleteSale,
  fetchBook,
  fetchBootstrap,
  fetchMe,
  login,
  logout,
  updateExpense,
  updatePartner,
  updateSale,
} from './lib/api';
import {
  cx,
  formatMoney,
  initialOf,
  todayDhaka,
} from './lib/format';
import { Icon } from './components/Icon';
import { PartnerPage } from './components/PartnerPage';
import { SalesPage } from './components/SalesPage';
import { SummaryPage } from './components/SummaryPage';
import { ExpenseModal } from './components/ExpenseModal';
import { SaleModal } from './components/SaleModal';
import { PartnerHeaderModal } from './components/PartnerHeaderModal';
import { NewBookModal } from './components/NewBookModal';
import { LoginModal } from './components/LoginModal';
import { ConfirmModal } from './components/ConfirmModal';
import {
  currentPushPermission,
  disablePushNotifications,
  enablePushNotifications,
  pushSupported,
  registerServiceWorker,
  requestNotificationPermission,
} from './lib/push';

interface PageRef {
  key: string;
  kind: 'partner' | 'dealer' | 'sales' | 'summary';
  title: string;
  partnerId?: number;
}

type ExpenseModalState =
  | { mode: 'create'; partnerId: number }
  | { mode: 'edit'; partnerId: number; entry: ExpenseEntry };

type SaleModalState = { mode: 'create' } | { mode: 'edit'; entry: SaleEntry };

type DeleteTarget =
  | { kind: 'expense'; entry: ExpenseEntry }
  | { kind: 'sale'; entry: SaleEntry };

interface ToastState {
  id: number;
  message: string;
  kind: 'ok' | 'error';
}

const store = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // private mode or full storage: the app still works without persistence
    }
  },
};

function buildPages(state: BookState): PageRef[] {
  const pages: PageRef[] = state.partners
    .filter((partner) => !partner.isDealer)
    .map((partner) => ({
      key: `partner-${partner.id}`,
      kind: 'partner',
      title: partner.name,
      partnerId: partner.id,
    }));
  const dealer = state.partners.find((partner) => partner.isDealer);
  if (dealer) {
    pages.push({
      key: `partner-${dealer.id}`,
      kind: 'dealer',
      title: 'ডিলার',
      partnerId: dealer.id,
    });
  }
  pages.push({ key: 'sales', kind: 'sales', title: 'বিক্রয়ের হিসাব' });
  pages.push({ key: 'summary', kind: 'summary', title: 'লাভ-লসের হিসাব' });
  return pages;
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [bookId, setBookId] = useState<number | null>(null);
  const [book, setBook] = useState<BookState | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);

  const [online, setOnline] = useState(() => navigator.onLine);
  const [live, setLive] = useState(false);

  const [identityId, setIdentityId] = useState<number | null>(null);
  const [identityChosen, setIdentityChosen] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [notice, setNotice] = useState<ChangeNotice | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const identityIdRef = useRef<number | null>(null);

  const [pageIndex, setPageIndex] = useState(0);
  const [turnDir, setTurnDir] = useState<'next' | 'prev' | null>(null);
  const [navSeq, setNavSeq] = useState(0);

  const [bookMenuOpen, setBookMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [expenseModal, setExpenseModal] = useState<ExpenseModalState | null>(null);
  const [saleModal, setSaleModal] = useState<SaleModalState | null>(null);
  const [headerPartnerId, setHeaderPartnerId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ id: Date.now(), message, kind });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const bookIdRef = useRef<number | null>(null);
  const switchSeq = useRef(0);
  const refreshInFlight = useRef(false);
  const refreshQueued = useRef(false);
  const refreshTimer = useRef<number | null>(null);
  const hadConnection = useRef(false);

  useEffect(() => {
    bookIdRef.current = bookId;
  }, [bookId]);

  useEffect(() => {
    registerServiceWorker();
  }, []);

  useEffect(() => {
    identityIdRef.current = identityId;
  }, [identityId]);

  const showNotice = useCallback((next: ChangeNotice) => {
    setNotice(next);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 9000);
  }, []);

  useEffect(() => {
    if (identityId === null) return;
    if (!pushSupported() || Notification.permission !== 'granted') return;
    let cancelled = false;
    void enablePushNotifications().then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, [identityId]);

  useEffect(() => {
    if (currentPushPermission() !== 'default') return;
    void requestNotificationPermission().then((permission) => {
      if (permission !== 'granted' || identityIdRef.current === null) return;
      void enablePushNotifications(Promise.resolve(permission));
    });
  }, []);

  const pages = useMemo(() => (book ? buildPages(book) : []), [book]);

  const identityPartner = useMemo(() => {
    if (identityId === null) return null;
    return (
      bootstrap?.partners.find((partner) => partner.id === identityId) ??
      book?.partners.find((partner) => partner.id === identityId) ??
      null
    );
  }, [identityId, bootstrap, book]);

  const actorName = identityPartner?.name ?? '';
  const today = todayDhaka();

  const refreshAll = useCallback(async (): Promise<boolean> => {
    if (refreshInFlight.current) {
      refreshQueued.current = true;
      return true;
    }
    refreshInFlight.current = true;
    try {
      const id = bookIdRef.current;
      const boot = await fetchBootstrap();
      setBootstrap(boot);
      if (id) {
        const state = await fetchBook(id);
        setBook(state);
      }
      setOnline(true);
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) setOnline(false);
      return false;
    } finally {
      refreshInFlight.current = false;
      if (refreshQueued.current) {
        refreshQueued.current = false;
        window.setTimeout(() => {
          void refreshAll();
        }, 0);
      }
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current !== null) return;
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      void refreshAll();
    }, 100);
  }, [refreshAll]);

  const loadInitial = useCallback(async () => {
    setInitializing(true);
    setLoadError(null);
    setBookError(null);
    try {
      const boot = await fetchBootstrap();
      setBootstrap(boot);
      const storedBook = store.get('khamar:bookId');
      const storedId = storedBook ? Number(storedBook) : null;
      const chosen = boot.books.find((item) => item.id === storedId) ?? boot.books[0];
      if (!chosen) throw new Error('এখনো কোনো খাতা তৈরি হয়নি।');

      const state = await fetchBook(chosen.id);
      bookIdRef.current = chosen.id;
      setBookId(chosen.id);
      setBook(state);
      setPageIndex(
        (() => {
          const built = buildPages(state);
          const saved = store.get(`khamar:page:${chosen.id}`);
          const index = built.findIndex((page) => page.key === saved);
          return index >= 0 ? index : 0;
        })(),
      );
      setTurnDir(null);

      const meId = await fetchMe();
      if (meId !== null) {
        setIdentityChosen(true);
        setIdentityId(meId);
      } else {
        setIdentityChosen(false);
        setIdentityId(null);
      }
      setOnline(true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'খাতা খোলা যায়নি। আবার চেষ্টা করুন।');
      if (error instanceof ApiError && error.status === 0) setOnline(false);
    } finally {
      setInitializing(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadBookById = useCallback(async (id: number, seq: number) => {
    try {
      const state = await fetchBook(id);
      if (seq !== switchSeq.current) return;
      setBook(state);
      const built = buildPages(state);
      const saved = store.get(`khamar:page:${id}`);
      const index = built.findIndex((page) => page.key === saved);
      setPageIndex(index >= 0 ? index : 0);
      setBookError(null);
      setOnline(true);
    } catch (error) {
      if (seq !== switchSeq.current) return;
      setBookError(error instanceof Error ? error.message : 'খাতা খোলা যায়নি। আবার চেষ্টা করুন।');
      if (error instanceof ApiError && error.status === 0) setOnline(false);
    }
  }, []);

  const switchBook = useCallback(
    (id: number) => {
      setBookMenuOpen(false);
      setMoreMenuOpen(false);
      if (id === bookIdRef.current) return;
      const seq = ++switchSeq.current;
      bookIdRef.current = id;
      setBookId(id);
      store.set('khamar:bookId', String(id));
      setBook(null);
      setBookError(null);
      setPageIndex(0);
      setTurnDir(null);
      void loadBookById(id, seq);
    },
    [loadBookById],
  );

  const retryBook = useCallback(() => {
    const id = bookIdRef.current ?? bookId;
    if (!id) {
      void loadInitial();
      return;
    }
    const seq = ++switchSeq.current;
    setBookError(null);
    setLoadError(null);
    void loadBookById(id, seq);
  }, [bookId, loadBookById, loadInitial]);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | null = null;
    let retry = 0;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (stopped) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      try {
        socket = new WebSocket(`${protocol}//${window.location.host}/api/ws`);
      } catch {
        reconnectTimer = window.setTimeout(connect, 3000);
        return;
      }

      socket.onopen = () => {
        setLive(true);
        retry = 0;
        if (hadConnection.current) scheduleRefresh();
        hadConnection.current = true;
      };
      socket.onmessage = (event) => {
        if (typeof event.data !== 'string' || event.data === 'pong') return;
        try {
          const message = JSON.parse(event.data) as ChangeEvent;
          if (message.type === 'changed') {
            scheduleRefresh();
            const incoming = message.notice;
            if (
              incoming &&
              (incoming.actorPartnerId === null ||
                incoming.actorPartnerId !== identityIdRef.current)
            ) {
              showNotice(incoming);
            }
          }
        } catch {
          // ignore malformed frames
        }
      };
      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // already closed
        }
      };
      socket.onclose = () => {
        setLive(false);
        if (stopped) return;
        const delay = Math.min(800 * 2 ** retry, 10000);
        retry += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();
    const pingTimer = window.setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send('ping');
    }, 25000);

    return () => {
      stopped = true;
      window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        socket?.close();
      } catch {
        // already closed
      }
    };
  }, [scheduleRefresh, showNotice]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      scheduleRefresh();
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [scheduleRefresh]);

  useEffect(() => {
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void refreshAll();
    }, 20000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) scheduleRefresh();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [refreshAll, scheduleRefresh]);

  useEffect(() => {
    if (pages.length > 0 && pageIndex >= pages.length) setPageIndex(pages.length - 1);
  }, [pages.length, pageIndex]);

  useEffect(() => {
    if (bookId && pages[pageIndex]) {
      store.set(`khamar:page:${bookId}`, pages[pageIndex].key);
    }
  }, [bookId, pages, pageIndex]);

  const navigateToIndex = useCallback(
    (target: number) => {
      if (pages.length === 0) return;
      const clamped = Math.max(0, Math.min(pages.length - 1, target));
      if (clamped === pageIndex) return;
      setTurnDir(clamped > pageIndex ? 'next' : 'prev');
      setNavSeq((value) => value + 1);
      setPageIndex(clamped);
    },
    [pages, pageIndex],
  );

  const goToKey = useCallback(
    (key: string) => {
      const index = pages.findIndex((page) => page.key === key);
      if (index >= 0) navigateToIndex(index);
    },
    [pages, navigateToIndex],
  );

  const handleLogin = useCallback(
    async (partnerId: number, pin: string) => {
      setLoginBusy(true);
      setLoginError(null);
      try {
        await login(partnerId, pin);
        setIdentityId(partnerId);
        setIdentityChosen(true);
        const index = pages.findIndex(
          (page) => page.kind === 'partner' && page.partnerId === partnerId,
        );
        if (index >= 0 && index !== pageIndex) navigateToIndex(index);
        const permission = currentPushPermission();
        if (permission === 'granted') {
          void enablePushNotifications(Promise.resolve(permission)).then((result) => {
            if (result.status === 'granted' && !result.subscribed) {
              notify('নোটিফিকেশন চালু করা যায়নি। আবার চেষ্টা করুন।', 'error');
            }
          });
        }
      } catch (error) {
        setLoginError(error instanceof Error ? error.message : 'ঢোকা যায়নি। আবার চেষ্টা করুন।');
      } finally {
        setLoginBusy(false);
      }
    },
    [pages, pageIndex, navigateToIndex, notify],
  );

  const handleLogout = useCallback(async () => {
    await disablePushNotifications();
    try {
      await logout();
    } catch {
      // সেশন মুছে গেলে সমস্যা নেই
    }
    setIdentityId(null);
    setIdentityChosen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (document.querySelector('.modal-backdrop')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') navigateToIndex(pageIndex - 1);
      else navigateToIndex(pageIndex + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigateToIndex, pageIndex]);

  const handleExpenseSubmit = async (payload: {
    entryDate: string;
    description: string;
    amountPaise: number;
    quantity?: string;
    expectedUpdatedAt?: string;
  }) => {
    if (!book || !expenseModal) return;
    try {
      if (expenseModal.mode === 'create') {
        await createExpense(book.book.id, {
          partnerId: expenseModal.partnerId,
          entryDate: payload.entryDate,
          description: payload.description,
          amountPaise: payload.amountPaise,
          quantity: payload.quantity,
          actorName,
        });
      } else {
        await updateExpense(expenseModal.entry.id, {
          entryDate: payload.entryDate,
          description: payload.description,
          amountPaise: payload.amountPaise,
          quantity: payload.quantity,
          expectedUpdatedAt: payload.expectedUpdatedAt,
          actorName,
        });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) void refreshAll();
      throw error;
    }
    await refreshAll();
    notify(expenseModal.mode === 'create' ? 'খরচ যোগ হয়েছে' : 'খরচ আপডেট হয়েছে');
  };

  const handleSaleSubmit = async (payload: {
    entryDate: string;
    party: string;
    pieces: number;
    weightHundredths: number;
    pricePaise: number;
    expectedUpdatedAt?: string;
  }) => {
    if (!book || !saleModal) return;
    try {
      if (saleModal.mode === 'create') {
        await createSale(book.book.id, {
          entryDate: payload.entryDate,
          party: payload.party,
          pieces: payload.pieces,
          weightHundredths: payload.weightHundredths,
          pricePaise: payload.pricePaise,
          actorName,
        });
      } else {
        await updateSale(saleModal.entry.id, {
          entryDate: payload.entryDate,
          party: payload.party,
          pieces: payload.pieces,
          weightHundredths: payload.weightHundredths,
          pricePaise: payload.pricePaise,
          expectedUpdatedAt: payload.expectedUpdatedAt,
          actorName,
        });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) void refreshAll();
      throw error;
    }
    await refreshAll();
    notify(saleModal.mode === 'create' ? 'বিক্রি যোগ হয়েছে' : 'বিক্রি আপডেট হয়েছে');
  };

  const handleHeaderSubmit = async (payload: {
    name: string;
    phone: string;
    newPin?: string;
    oldPin?: string;
  }) => {
    if (headerPartnerId === null) return;
    try {
      await updatePartner(headerPartnerId, {
        name: payload.name,
        phone: payload.phone,
        ...(payload.newPin ? { newPin: payload.newPin, oldPin: payload.oldPin } : {}),
        actorName,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) void refreshAll();
      throw error;
    }
    await refreshAll();
    notify(
      payload.newPin
        ? identityId === 1 && headerPartnerId !== 1
          ? 'পিন রিসেট হয়েছে'
          : 'পিন বদলে গেছে'
        : 'পাতার হেডার আপডেট হয়েছে',
    );
  };

  const handleCreateBook = async (payload: {
    name: string;
    partnerIds: number[];
    newPartnerNames: string[];
    newPartnerPins: string[];
  }) => {
    const result = await createBook({ ...payload, actorName });
    switchSeq.current += 1;
    bookIdRef.current = result.bookId;
    setBookId(result.bookId);
    setBook(result.state);
    setPageIndex(0);
    setTurnDir(null);
    setBookError(null);
    setLoadError(null);
    store.set('khamar:bookId', String(result.bookId));
    try {
      setBootstrap(await fetchBootstrap());
    } catch {
      void refreshAll();
    }
    notify('নতুন খাতা তৈরি হয়েছে');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'expense') {
        await deleteExpense(deleteTarget.entry.id, {
          expectedUpdatedAt: deleteTarget.entry.updatedAt,
          actorName,
        });
      } else {
        await deleteSale(deleteTarget.entry.id, {
          expectedUpdatedAt: deleteTarget.entry.updatedAt,
          actorName,
        });
      }
      setDeleteTarget(null);
      await refreshAll();
      notify('এন্ট্রি মুছে ফেলা হয়েছে');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'মুছে ফেলা যায়নি।', 'error');
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        setDeleteTarget(null);
        void refreshAll();
      }
    } finally {
      setDeleting(false);
    }
  };

  const partnerPages = pages.filter((page) => page.kind === 'partner');
  const sharedPages = pages.filter((page) => page.kind !== 'partner');

  if (initializing) {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <span className="boot-mark">
            <Icon name="book" size={30} />
          </span>
          <h1>খাতা খোলা হচ্ছে…</h1>
          <p>এক মুহূর্ত অপেক্ষা করুন।</p>
          <span className="loader-bar" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (!book) {
    const errorText = loadError ?? bookError;
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <span className="boot-mark">
            <Icon name={errorText ? 'wifiOff' : 'book'} size={30} />
          </span>
          <h1>{errorText ? 'খাতা খুলতে সমস্যা হয়েছে' : 'খাতা খোলা হচ্ছে…'}</h1>
          <p>{errorText ?? 'এক মুহূর্ত অপেক্ষা করুন।'}</p>
          {errorText ? (
            <button type="button" className="btn btn-primary" onClick={retryBook}>
              <Icon name="refresh" size={16} />
              আবার চেষ্টা করুন
            </button>
          ) : (
            <span className="loader-bar" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  }

  const safePageIndex = Math.min(pageIndex, Math.max(pages.length - 1, 0));
  const currentPage = pages[safePageIndex];
  const currentPartner =
    currentPage && (currentPage.kind === 'partner' || currentPage.kind === 'dealer')
      ? book.partners.find((partner) => partner.id === currentPage.partnerId)
      : undefined;

  const expensePartner =
    expenseModal && book
      ? book.partners.find((partner) => partner.id === expenseModal.partnerId)
      : undefined;
  const headerPartner =
    headerPartnerId !== null
      ? book.partners.find((partner) => partner.id === headerPartnerId)
      : undefined;
  const currentBookName =
    book.book.name ??
    bootstrap?.books.find((item) => item.id === bookId)?.name ??
    'খাতা';

  const identityModalOpen = !identityChosen && !initializing && book !== null;

  let pageBody: React.ReactNode = null;
  if (currentPage) {
    if (currentPage.kind === 'partner' && currentPartner) {
      const canEdit = identityId === currentPartner.id;
      pageBody = (
        <PartnerPage
          page={currentPartner}
          online={online}
          canEdit={canEdit}
          canResetPin={identityId === 1 && currentPartner.id !== 1}
          onAdd={() => setExpenseModal({ mode: 'create', partnerId: currentPartner.id })}
          onEdit={(entry) =>
            setExpenseModal({ mode: 'edit', partnerId: currentPartner.id, entry })
          }
          onDelete={(entry) => setDeleteTarget({ kind: 'expense', entry })}
          onEditHeader={() => setHeaderPartnerId(currentPartner.id)}
        />
      );
    } else if (currentPage.kind === 'dealer' && currentPartner) {
      const canEdit = identityId !== null;
      pageBody = (
        <PartnerPage
          page={currentPartner}
          online={online}
          canEdit={canEdit}
          onAdd={() => setExpenseModal({ mode: 'create', partnerId: currentPartner.id })}
          onEdit={(entry) =>
            setExpenseModal({ mode: 'edit', partnerId: currentPartner.id, entry })
          }
          onDelete={(entry) => setDeleteTarget({ kind: 'expense', entry })}
          onEditHeader={() => setHeaderPartnerId(currentPartner.id)}
        />
      );
    } else if (currentPage.kind === 'sales') {
      pageBody = (
        <SalesPage
          sales={book.sales}
          totals={{
            totalPieces: book.totals.totalPieces,
            totalWeightHundredths: book.totals.totalWeightHundredths,
            totalSalesPaise: book.totals.totalSalesPaise,
          }}
          online={online}
          canEdit={identityId !== null}
          onAdd={() => setSaleModal({ mode: 'create' })}
          onEdit={(entry) => setSaleModal({ mode: 'edit', entry })}
          onDelete={(entry) => setDeleteTarget({ kind: 'sale', entry })}
        />
      );
    } else if (currentPage.kind === 'summary') {
      pageBody = (
        <SummaryPage
          state={book}
          onGoToPartner={(partnerId) => goToKey(`partner-${partnerId}`)}
        />
      );
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">
              <Icon name="book" size={20} />
            </span>
            <span className="brand-copy">
              <strong>খামার খাতা</strong>
              <small>যৌথ খামারের হিসাব</small>
            </span>
          </div>

          <div className="topbar-controls">
            <div className="book-switch-wrap">
              <button
                type="button"
                className="book-switch"
                onClick={() => {
                  setBookMenuOpen((value) => !value);
                  setMoreMenuOpen(false);
                }}
                aria-expanded={bookMenuOpen}
                aria-haspopup="menu"
              >
                <span className="book-switch-icon">
                  <Icon name="book" size={15} />
                </span>
                <span className="book-switch-copy">
                  <small>চলতি খাতা</small>
                  <strong>{currentBookName}</strong>
                </span>
                <Icon name="chevronDown" size={15} />
              </button>

              {bookMenuOpen ? (
                <div className="menu-panel book-menu" role="menu">
                  <div className="menu-caption">খাতা বদলান</div>
                  {bootstrap?.books.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cx('book-menu-item', item.id === bookId && 'active')}
                      onClick={() => switchBook(item.id)}
                      role="menuitem"
                    >
                      <span className="book-menu-copy">
                        <strong>{item.name}</strong>
                        <small>{item.partnerCount} জন পার্টনার</small>
                      </span>
                      {item.id === bookId ? <Icon name="check" size={16} /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div
              className={cx(
                'live-pill',
                !online ? 'offline' : live ? 'live' : 'connecting',
              )}
              title={
                !online
                  ? 'ইন্টারনেট সংযোগ নেই'
                  : live
                    ? 'লাইভ আপডেট চালু'
                    : 'লাইভ সংযোগ তৈরি হচ্ছে'
              }
            >
              <span className="live-dot" />
              <span>{!online ? 'অফলাইন' : live ? 'লাইভ' : 'সংযোগ হচ্ছে…'}</span>
            </div>

            <button
              type="button"
              className="identity-chip"
              onClick={async () => {
                setBookMenuOpen(false);
                setMoreMenuOpen(false);
                await handleLogout();
              }}
              title="লগআউট করুন"
            >
              <span className="avatar avatar-green">
                {identityPartner ? initialOf(identityPartner.name) : <Icon name="eye" size={15} />}
              </span>
              <span className="identity-chip-copy">
                <small>আপনি</small>
                <strong>{identityPartner?.name ?? 'দর্শক'}</strong>
              </span>
            </button>

            <div className="more-wrap">
              <button
                type="button"
                className="icon-btn more-btn"
                onClick={() => {
                  setMoreMenuOpen((value) => !value);
                  setBookMenuOpen(false);
                }}
                aria-label="আরও অপশন"
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
              >
                <Icon name="dots" size={20} />
              </button>
              {moreMenuOpen ? (
                <div className="menu-panel more-menu" role="menu">
                  <button
                    type="button"
                    className="menu-action"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setBookMenuOpen(false);
                      setNewBookOpen(true);
                    }}
                    role="menuitem"
                  >
                    <span className="menu-action-icon">
                      <Icon name="plus" size={16} />
                    </span>
                    <span>
                      <strong>নতুন খাতা খুলুন</strong>
                      <small>নতুন চেইনের হিসাব শুরু করুন</small>
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {(bookMenuOpen || moreMenuOpen) && (
        <button
          type="button"
          className="menu-scrim"
          aria-label="মেনু বন্ধ করুন"
          onClick={() => {
            setBookMenuOpen(false);
            setMoreMenuOpen(false);
          }}
        />
      )}

      {!online ? (
        <div className="offline-banner" role="status">
          <Icon name="wifiOff" size={15} />
          <span>ইন্টারনেট নেই</span>
        </div>
      ) : null}

      <main className="stage">
        <nav className="ledger-tabs" aria-label="খাতার পাতা">
          <div className="ledger-tab-row partner-tab-row">
            {partnerPages.map((page) => (
              <button
                key={page.key}
                type="button"
                className={cx(
                  'ledger-tab partner-tab',
                  currentPage?.key === page.key && 'active',
                )}
                onClick={() => navigateToIndex(pages.findIndex((item) => item.key === page.key))}
                aria-current={currentPage?.key === page.key ? 'page' : undefined}
              >
                <span className="slip-lines" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="ledger-tab-label">{page.title}</span>
              </button>
            ))}
          </div>
          <div className="ledger-tab-row shared-tab-row">
            {sharedPages.map((page) => (
              <button
                key={page.key}
                type="button"
                className={cx(
                  'ledger-tab shared-tab',
                  currentPage?.key === page.key && 'active',
                )}
                onClick={() => navigateToIndex(pages.findIndex((item) => item.key === page.key))}
                aria-current={currentPage?.key === page.key ? 'page' : undefined}
              >
                <span className="slip-lines" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="ledger-tab-label">{page.title}</span>
              </button>
            ))}
          </div>
        </nav>

        <div className="book-stage">
          <article
            key={`${currentPage?.key ?? 'page'}-${navSeq}`}
            className={cx('paper', turnDir ? `turn-${turnDir}` : '')}
          >
            <div className="paper-top">
              <span className="paper-book">
                <Icon name="book" size={14} />
                <span>{book.book.name}</span>
              </span>
              <span className="paper-page">
                পাতা {safePageIndex + 1} / {pages.length}
              </span>
            </div>
            {pageBody}
            <div className="paper-foot">
              <span>খামার খাতা</span>
              <span>{currentPage?.title}</span>
            </div>
          </article>
        </div>
      </main>

      {identityModalOpen ? (
        <LoginModal
          partners={book.partners}
          onLogin={handleLogin}
          onViewer={() => {
            setIdentityId(null);
            setIdentityChosen(true);
          }}
          busy={loginBusy}
          error={loginError}
        />
      ) : null}

      {newBookOpen ? (
        <NewBookModal
          partners={bootstrap?.partners ?? []}
          offline={!online}
          onClose={() => setNewBookOpen(false)}
          onSubmit={handleCreateBook}
        />
      ) : null}

      {expenseModal && expensePartner ? (
        <ExpenseModal
          mode={expenseModal.mode}
          showQuantity={expensePartner.isDealer}
          initial={expenseModal.mode === 'edit' ? expenseModal.entry : undefined}
          defaultDate={today}
          offline={!online}
          onClose={() => setExpenseModal(null)}
          onSubmit={handleExpenseSubmit}
        />
      ) : null}

      {saleModal ? (
        <SaleModal
          mode={saleModal.mode}
          initial={saleModal.mode === 'edit' ? saleModal.entry : undefined}
          defaultDate={today}
          offline={!online}
          onClose={() => setSaleModal(null)}
          onSubmit={handleSaleSubmit}
        />
      ) : null}

      {headerPartner ? (
        <PartnerHeaderModal
          partner={headerPartner}
          offline={!online}
          resetMode={identityId === 1 && headerPartner.id !== 1}
          onClose={() => setHeaderPartnerId(null)}
          onSubmit={handleHeaderSubmit}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmModal
          title="এন্ট্রি মুছে ফেলবেন?"
          message={
            deleteTarget.kind === 'expense'
              ? `“${deleteTarget.entry.description}” (${formatMoney(deleteTarget.entry.amountPaise)}) মুছে ফেললে মোট খরচ কমে যাবে। এটি ফেরানো যাবে না।`
              : `“${deleteTarget.entry.party}” — ${formatMoney(deleteTarget.entry.totalPaise)} এর বিক্রিটি মুছে ফেললে মোট বিক্রি কমে যাবে। এটি ফেরানো যাবে না।`
          }
          confirmLabel="হ্যাঁ, মুছে ফেলুন"
          busy={deleting}
          onConfirm={() => void handleConfirmDelete()}
          onClose={() => setDeleteTarget(null)}
        />
      ) : null}

      {notice ? (
        <div className="notice-pop" role="status" aria-live="polite">
          <span className="notice-pop-icon">
            <Icon name="bell" size={18} />
          </span>
          <span className="notice-pop-copy">
            <strong>{notice.title}</strong>
            <small>{notice.body}</small>
          </span>
          <button
            type="button"
            className="notice-pop-close"
            aria-label="নোটিফিকেশন বন্ধ করুন"
            onClick={() => setNotice(null)}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ) : null}

      {toast ? (
        <div className={cx('toast', toast.kind)} role="status" key={toast.id}>
          <Icon name={toast.kind === 'error' ? 'info' : 'check'} size={16} />
          <span>{toast.message}</span>
        </div>
      ) : null}

      <span className="sr-only" aria-live="polite">
        {live ? 'লাইভ আপডেট চালু' : 'লাইভ সংযোগ নেই'}
      </span>
    </div>
  );
}
