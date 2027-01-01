import { useState, useEffect, useRef } from "react";
import AppLayout from "@/components/AppLayout";
import { enqueueRegisterDeletion, enqueueRegisterPages, flushRegisterPages, hasPendingRegisterPages, type RegisterPage } from "@/lib/schoolRegisterPages";
import { libraryStorageKey, type LibraryEntry } from "@/lib/libraryRegister";
import { exportSchoolRegister, isFormattedRegister, readSchoolRegisterRows, type SchoolStockMovement } from "@/lib/schoolRegisterFiles";
import { lanLoad } from "@/hooks/useLanStorage";
import LibraryRegister from "@/components/LibraryRegister";
import { useSchoolIdentity } from "@/hooks/useSchoolIdentity";
import InventoryExchange from "@/components/InventoryExchange";
import type { InventoryLine, SavedSchoolRegister } from "@/lib/inventoryExchange";
import TeacherAbsenceTracker from "@/components/TeacherAbsenceTracker";
import { useAuth } from "@/hooks/useAuth";
import { useFinance } from "@/context/FinanceContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Plus,
  Trash2,
  FileDown,
  FileUp,
  FileText,
  ClipboardList,
  Save,
  History,
  CalendarIcon,
  ArrowRightLeft,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import PizZip from "pizzip";
import ImportMappingDialog, { type SystemField, type ImportMappingResult, shouldSkipRow } from "@/components/ImportMappingDialog";
import {
  fillInterrogationForm, fillCasualLeaveForm, fillNoPaymentForm,
  exportDisposalDocx,
  type DisposalDocxItem,
} from "@/lib/fillSecretaryForms";

// ─── Types ───
interface InventoryItem {
  id: string;
  serialNumber: number;
  itemName: string;
  actualBalance: number;
  existing: number;
  quantity?: number;
  pageNumber?: number;
  unit?: string;
  movements?: SchoolStockMovement[];
  shortage: number;
  surplus: number;
  unitPrice: number;
  totalPrice: number;
  disposalQuantity: number;
}

interface DisposalItem {
  id: string;
  serialNumber: number;
  pageNumber: string;
  itemName: string;
  grade: string;
  editionDate: string;
  quantityNum: number;
  quantityWords: string;
  unitPrice: number;
  totalPrice: number;
  entryDate: string;
  reason: string;
  sourceCategoryId?: string;
  sourceItemId?: string;
}

interface DisposalRecord {
  id: string;
  date: string;
  category: string;
  items: DisposalItem[];
  committeeMember1: string;
  committeeMember2: string;
  committeeMember3: string;
  directorName: string;
}

interface InventoryToDisposalItem {
  sourceCategoryId: string;
  sourceCategoryLabel: string;
  sourceItemId: string;
  itemName: string;
  grade: string;
  unitPrice: number;
  quantityNum: number;
}

const INVENTORY_CATEGORIES = [
  { id: "sports", label: "المواد الرياضية", icon: "🏀" },
  { id: "vocational", label: "المواد المهنية", icon: "🔧" },
  { id: "furniture", label: "الأثاث المدرسي", icon: "🪑" },
  { id: "computers", label: "الحاسوب", icon: "💻" },
  { id: "physics_lab", label: "مختبر الفيزياء", icon: "⚡" },
  { id: "biology_lab", label: "مختبر الأحياء", icon: "🔬" },
  { id: "chemistry_lab", label: "مختبر الكيمياء", icon: "🧪" },
  { id: "textbooks", label: "الكتب المدرسية", icon: "📚" },
  { id: "other", label: "مواد أخرى", icon: "📦" },
];

type RegisterCategory = (typeof INVENTORY_CATEGORIES)[number];
type RegisterSettings = { custom: RegisterCategory[]; hidden: string[] };
const emptyRegisterSettings: RegisterSettings = { custom: [], hidden: [] };
const registerSettingsKey = (userId: string) => "school_inventory_register_settings_" + userId;
const activeRegisters = ({ custom, hidden }: RegisterSettings) =>
  [...INVENTORY_CATEGORIES, ...custom].filter(({ id }) => !hidden.includes(id));

interface InventoryRecord {
  id: string;
  savedAt: string;
  categoryId: string;
  categoryLabel: string;
  items: InventoryItem[];
}

const STORAGE_KEY_PREFIX = "school_inventory_";
const INVENTORY_RECORDS_KEY_PREFIX = "school_inventory_records_";
const INVENTORY_DISPOSAL_QUEUE_KEY = "inventory_disposal_queue";
const DISPOSAL_STORAGE_KEY = "school_disposal_records";
const FONT_NAME = "Traditional Arabic";

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const normalizeDigits = (input: string) =>
  input
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d).toString())
    .replace(/[٫]/g, ".")
    .replace(/[٬,]/g, "")
    .trim();

const toNumber = (value: unknown) => {
  if (value === null || value === undefined) return 0;
  const raw = normalizeDigits(String(value));
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

const splitToDinarFils = (value: number) => {
  const normalized = Number.isFinite(value) ? Number(value) : 0;
  const dinar = Math.floor(normalized);
  const fils = Math.round((normalized - dinar) * 1000);
  return {
    dinar,
    fils,
    dinarText: dinar ? String(dinar) : "0",
    filsText: fils ? String(fils).padStart(3, "0") : "000",
  };
};

const getCurrencyBreakdownLabel = (value: number) => {
  const { dinarText, filsText } = splitToDinarFils(value);
  return `دينار ${dinarText} • فلس ${filsText}`;
};

const getInitialDisposalQuantity = (existing: number, shortage: number, savedValue?: number) => {
  const available = Math.max(0, Number(existing) || 0);
  if (available === 0) return 0;

  const preferred = typeof savedValue === "number" && Number.isFinite(savedValue)
    ? savedValue
    : Number(shortage) > 0
      ? Number(shortage)
      : 1;

  return Math.min(Math.max(preferred, 1), available);
};

// ─── LocalStorage helpers (with LAN sync) ───
function getElectronLanHelper() {
  return (window as any)?.electronAPI?.lan;
}

async function lanSyncSave(key: string, data: any) {
  localStorage.setItem(key, JSON.stringify(data));
  const lan = getElectronLanHelper();
  if (!lan) return;
  try {
    const conn = await lan.isConnected();
    if (conn?.connected) {
      await lan.setData(key, data);
    }
  } catch {}
}

function loadInventory(userId: string, category: string): InventoryItem[] {
  try {
    const data = localStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}_${category}`);
    if (!data) return [];
    const parsed = JSON.parse(data);

    return parsed.map((item: any) => {
      const actualBalance = Number(item.actualBalance ?? item.quantity ?? 0);
      const existing = Number(item.existing ?? item.quantity ?? 0);
      const shortage = Number(item.shortage ?? 0);
      const surplus = Number(item.surplus ?? 0);
      const unitPrice = Number(item.unitPrice ?? 0);
      const totalPrice = Number(item.totalPrice ?? 0);

      return {
        id: item.id || generateId(),
        serialNumber: item.serialNumber || 1,
        itemName: item.itemName || "",
        pageNumber: item.pageNumber,
        unit: typeof item.unit === "string" ? item.unit : undefined,
        movements: Array.isArray(item.movements) ? item.movements : undefined,
        actualBalance,
        existing,
        shortage,
        surplus,
        unitPrice,
        totalPrice,
        disposalQuantity: getInitialDisposalQuantity(existing, shortage, Number(item.disposalQuantity)),
      };
    });
  } catch {
    return [];
  }
}

function shareableMovements(movements: SchoolStockMovement[] | undefined): RegisterPage["movements"] {
  return (movements ?? []).map(({ date, reference, party, direction, quantity, balance }) =>
    ({ date, reference, party, direction, quantity, balance }));
}

async function collectInventoryReport(userId: string, includeMovements = false): Promise<(InventoryLine & Pick<RegisterPage, "page" | "unit" | "movements">)[]> {
  try {
    const lan = getElectronLanHelper();
    const connection = await lan?.isConnected();
    const connectedClient = connection?.connected && connection?.mode === "client";
    const byCategory = await Promise.all(activeRegisters(await lanLoad(registerSettingsKey(userId), emptyRegisterSettings)).map(async ({ id }) => {
      const key = `${STORAGE_KEY_PREFIX}${userId}_${id}`;
      const saved = localStorage.getItem(key);
      const local = saved === null ? [] : JSON.parse(saved);
      if (!Array.isArray(local)) throw new Error("Invalid local inventory");
      const shared = connectedClient ? await lan.getData(key) : null;
      if (connectedClient && (!shared?.success || (shared.data != null && !Array.isArray(shared.data)))) {
        throw new Error("Unable to read shared inventory");
      }
      const records = Array.isArray(shared?.data) ? shared.data : local;
      return records.filter((item) => String(item.itemName ?? "").trim()).map((item) => ({
        category: id,
        page: Number(item.pageNumber ?? item.serialNumber),
        unit: String(item.unit ?? ""),
        name: String(item.itemName).trim(),
        ...(includeMovements ? { movements: shareableMovements(item.movements) } : {}),
        balance: Number(item.actualBalance ?? item.quantity ?? 0),
        existing: Number(item.existing ?? item.quantity ?? 0),
        shortage: Number(item.shortage ?? 0),
        surplus: Number(item.surplus ?? 0),
        disposal: Number(item.disposalQuantity ?? 0),
      }));
    }));
    const rows = byCategory.flat();
    if (rows.some((row) => row.name.length > 250 ||
      [row.balance, row.existing, row.shortage, row.surplus, row.disposal].some(
        (quantity) => !Number.isFinite(quantity) || quantity < 0 || quantity > 1_000_000_000,
      ))) {
      throw new Error("Invalid inventory quantities");
    }
    return rows;
  } catch {
    const error = new Error("تعذر تجهيز الجرد. راجع أسماء المواد والكميات واتصال الشبكة المدرسية.");
    error.name = "InventoryReadError";
    throw error;
  }
}

async function collectRegisterPages(userId: string): Promise<RegisterPage[]> {
  const [materials, library] = await Promise.all([
    collectInventoryReport(userId, true), lanLoad<LibraryEntry[]>(libraryStorageKey(userId), []),
  ]);
  return [
    ...materials.map(({ category, page, name, unit, balance, existing, movements }) => ({ category, page, name, unit, balance, existing, movements })),
    ...library.map((entry) => ({ category: "library", page: entry.serial, name: entry.title, unit: "نسخة",
      balance: 1, existing: entry.outgoingNumber || entry.outgoingDate ? 0 : 1 })),
  ];
}

function saveInventory(userId: string, category: string, items: InventoryItem[]) {
  lanSyncSave(`${STORAGE_KEY_PREFIX}${userId}_${category}`, items);
}

function loadInventoryRecords(userId: string, category: string): InventoryRecord[] {
  try {
    const data = localStorage.getItem(`${INVENTORY_RECORDS_KEY_PREFIX}${userId}_${category}`);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

async function collectSavedSchoolRegisters(userId: string): Promise<SavedSchoolRegister[]> {
  try {
    const lan = getElectronLanHelper();
    const connection = await lan?.isConnected();
    const fromLan = connection?.connected && connection?.mode === "client";
    const byCategory = await Promise.all(activeRegisters(await lanLoad(registerSettingsKey(userId), emptyRegisterSettings)).map(async ({ id, label }) => {
      const key = `${INVENTORY_RECORDS_KEY_PREFIX}${userId}_${id}`;
      const response = fromLan ? await lan.getData(key) : null;
      if (fromLan && (!response?.success || (response.data != null && !Array.isArray(response.data)))) {
        throw new Error("Unavailable LAN register");
      }
      const records: InventoryRecord[] = Array.isArray(response?.data) ? response.data : loadInventoryRecords(userId, id);
      return records.map((record) => ({
        key: id + "/" + record.id,
        label: label + " · " + (Number.isNaN(Date.parse(record.savedAt)) ? record.savedAt :
          new Intl.DateTimeFormat("ar-JO", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" }).format(new Date(record.savedAt))),
        items: record.items.filter((item) => String(item.itemName ?? "").trim()).map((item) => ({
          category: id, name: String(item.itemName).trim(),
          balance: Number(item.actualBalance ?? item.quantity ?? 0), existing: Number(item.existing ?? item.quantity ?? 0),
          shortage: Number(item.shortage ?? 0), surplus: Number(item.surplus ?? 0), disposal: Number(item.disposalQuantity ?? 0),
        })),
      }));
    }));
    return byCategory.flat();
  } catch {
    const error = new Error("تعذر قراءة السجلات المحفوظة. راجع اتصال الشبكة المدرسية.");
    error.name = "InventoryReadError";
    throw error;
  }
}

function saveInventoryRecords(userId: string, category: string, records: InventoryRecord[]) {
  lanSyncSave(`${INVENTORY_RECORDS_KEY_PREFIX}${userId}_${category}`, records);
}

function loadInventoryDisposalQueue(userId: string): InventoryToDisposalItem[] {
  try {
    const data = localStorage.getItem(`${INVENTORY_DISPOSAL_QUEUE_KEY}_${userId}`);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

function saveInventoryDisposalQueue(userId: string, items: InventoryToDisposalItem[]) {
  lanSyncSave(`${INVENTORY_DISPOSAL_QUEUE_KEY}_${userId}`, items);
}

function loadDisposals(userId: string): DisposalRecord[] {
  try {
    const data = localStorage.getItem(`${DISPOSAL_STORAGE_KEY}_${userId}`);
    return data ? JSON.parse(data) : [];
  } catch { return []; }
}

function saveDisposals(userId: string, records: DisposalRecord[]) {
  lanSyncSave(`${DISPOSAL_STORAGE_KEY}_${userId}`, records);
}

// ─── Inventory Tab Component ───
function InventoryTab({
  category,
  userId,
  schoolName,
  directorateName,
  directorName,
  committeeMember,
  committeeMember2,
}: {
  category: RegisterCategory;
  userId: string;
  schoolName: string;
  directorateName: string;
  directorName: string;
  committeeMember: string;
  committeeMember2: string;
}) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [records, setRecords] = useState<InventoryRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wordInputRef = useRef<HTMLInputElement>(null);

  // Import mapping dialog state
  const [mappingOpen, setMappingOpen] = useState(false);
  const [mappingColumns, setMappingColumns] = useState<string[]>([]);
  const [mappingPreview, setMappingPreview] = useState<string[][]>([]);
  const [mappingAllRows, setMappingAllRows] = useState<string[][]>([]);

  const INVENTORY_SYSTEM_FIELDS: SystemField[] = [
    { key: "itemName", label: "اللوازم", required: true },
    { key: "actualBalance", label: "الرصيد الفعلي" },
    { key: "existing", label: "الموجود" },
    { key: "shortage", label: "النقص" },
    { key: "surplus", label: "الزيادة" },
    { key: "unitPrice", label: "السعر الإفرادي", allowDinarFilsCombine: true },
    { key: "totalPrice", label: "السعر الإجمالي", allowDinarFilsCombine: true },
  ];

  useEffect(() => {
    const loadData = async () => {
      const lan = getElectronLanHelper();
      let lanConnected = false;
      if (lan) {
        try {
          const conn = await lan.isConnected();
          lanConnected = conn?.connected && conn?.mode === 'client';
        } catch {}
      }

      if (lanConnected && lan) {
        try {
          const invKey = `${STORAGE_KEY_PREFIX}${userId}_${category.id}`;
          const recKey = `${INVENTORY_RECORDS_KEY_PREFIX}${userId}_${category.id}`;
          const invResult = await lan.getData(invKey);
          const recResult = await lan.getData(recKey);
          if (invResult?.success && invResult.data) {
            setItems(invResult.data);
            localStorage.setItem(invKey, JSON.stringify(invResult.data));
          } else {
            setItems(loadInventory(userId, category.id));
          }
          if (recResult?.success && recResult.data) {
            setRecords(recResult.data);
            localStorage.setItem(recKey, JSON.stringify(recResult.data));
          } else {
            setRecords(loadInventoryRecords(userId, category.id));
          }
          return;
        } catch {}
      }
      setItems(loadInventory(userId, category.id));
      setRecords(loadInventoryRecords(userId, category.id));
    };
    loadData();
  }, [userId, category.id]);

  const save = (newItems: InventoryItem[]) => {
    const normalized = newItems.map((item, idx) => ({ ...item, serialNumber: idx + 1 }));
    setItems(normalized);
    saveInventory(userId, category.id, normalized);
  };

  const parseInventoryCells = (cells: string[]): Omit<InventoryItem, "id" | "serialNumber"> | null => {
    const values = cells.map((cell) => cell.trim());
    if (values.every((value) => !value)) return null;

    const rowText = values.join(" ");
    if (
      rowText.includes("اللوازم") ||
      rowText.includes("السعر") ||
      rowText.includes("لجنة") ||
      rowText.includes("التوقيع") ||
      rowText.includes("التاريخ")
    ) {
      return null;
    }

    // New Word/Excel format with دينار/فلس split (11 cols)
    if (values.length >= 11 && values[9]) {
      const unitPrice = toNumber(values[3]) + toNumber(values[4]) / 1000;
      const totalPrice = toNumber(values[1]) + toNumber(values[2]) / 1000;
      const actualBalance = toNumber(values[8]);
      const existing = toNumber(values[7]);
      let shortage = toNumber(values[6]);
      let surplus = toNumber(values[5]);

      if (!shortage && !surplus) {
        const diff = existing - actualBalance;
        shortage = diff < 0 ? Math.abs(diff) : 0;
        surplus = diff > 0 ? diff : 0;
      }

      return {
        itemName: values[9],
        actualBalance,
        existing,
        shortage,
        surplus,
        unitPrice,
        totalPrice: totalPrice || unitPrice * shortage,
        disposalQuantity: getInitialDisposalQuantity(existing, shortage),
      };
    }

    // Legacy 8-column format
    if (values.length >= 8 && (values[1] || values[0])) {
      const itemName = values[1] || values[0];
      if (!itemName) return null;
      const actualBalance = toNumber(values[2]);
      const existing = toNumber(values[3]);
      const shortage = toNumber(values[4]);
      const surplus = toNumber(values[5]);
      const unitPrice = toNumber(values[6]);
      const totalPrice = toNumber(values[7]) || unitPrice * shortage;

      return {
        itemName,
        actualBalance,
        existing,
        shortage,
        surplus,
        unitPrice,
        totalPrice,
        disposalQuantity: getInitialDisposalQuantity(existing, shortage),
      };
    }

    return null;
  };

  const [stockPage, setStockPage] = useState("");
  const selectedStock = items.find((item) => item.id === stockPage) ?? items[0];
  const canSetOpeningBalance = !!selectedStock && !selectedStock.movements?.length &&
    selectedStock.actualBalance === 0 && selectedStock.existing === 0;
  const nextPage = Math.max(0, ...items.map((item) => item.pageNumber ?? item.serialNumber)) + 1;

  function shareRegisterPage(entry: RegisterPage) {
    if (userId === "anonymous") return;
    try {
      enqueueRegisterPages(userId, [entry], false);
      void flushRegisterPages(userId).catch(() => {});
    } catch {
      toast({ title: "حُفظت الصفحة محليًا. أرسل السجل الكامل من تقارير المديرية.", variant: "destructive" });
    }
  }

  function addStockPage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const pageNumber = Number(values.get("page"));
    const itemName = String(values.get("name")).trim();
    const unit = String(values.get("unit")).trim();
    if (!itemName || !unit || !Number.isSafeInteger(pageNumber) || pageNumber < 1) return;
    if (items.some((item) => (item.pageNumber ?? item.serialNumber) === pageNumber)) {
      toast({ title: "رقم الصفحة مستخدم في هذا السجل", variant: "destructive" });
      return;
    }
    const id = generateId();
    save([...items, { id, serialNumber: pageNumber, pageNumber, itemName, unit,
      actualBalance: 0, existing: 0, shortage: 0, surplus: 0, unitPrice: 0, totalPrice: 0, disposalQuantity: 0,
    }]);
    setStockPage(id);
    form.reset();
    shareRegisterPage({ category: category.id, page: pageNumber, name: itemName, unit, balance: 0, existing: 0 });
  }

  function addStockMovement(event: React.FormEvent<HTMLFormElement>, opening = false) {
    event.preventDefault();
    if (!selectedStock || (opening && !canSetOpeningBalance)) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const quantity = Number(values.get("quantity"));
    const direction = !opening && values.get("direction") === "issue" ? "issue" : "receive";
    const party = opening ? "الرصيد المرحّل" : String(values.get("party") ?? "").trim();
    const reference = opening ? "رصيد افتتاحي" : String(values.get("reference") ?? "").trim();
    const date = String(values.get("date") ?? "");
    if (!party || !reference || !date || !Number.isFinite(quantity) || quantity < 0.001 || quantity > 1_000_000_000) return;
    const delta = direction === "receive" ? quantity : -quantity;
    const actualBalance = Math.round((selectedStock.actualBalance + delta) * 1000) / 1000;
    const existing = Math.round((selectedStock.existing + delta) * 1000) / 1000;
    if (actualBalance < 0 || existing < 0) {
      toast({ title: "الكمية المصروفة أكبر من الرصيد أو الموجود", variant: "destructive" });
      return;
    }
    const shortage = Math.max(0, Math.round((actualBalance - existing) * 1000) / 1000);
    const surplus = Math.max(0, Math.round((existing - actualBalance) * 1000) / 1000);
    const movement = { id: generateId(), date, reference, party, direction, quantity, balance: actualBalance } satisfies SchoolStockMovement;
    save(items.map((item) => item.id !== selectedStock.id ? item : { ...item, actualBalance, existing, shortage, surplus,
      totalPrice: shortage * item.unitPrice,
      disposalQuantity: getInitialDisposalQuantity(existing, shortage, item.disposalQuantity),
      movements: [...(item.movements ?? []), movement],
    }));
    const name = selectedStock.itemName.trim();
    if (name) shareRegisterPage({ category: category.id, page: selectedStock.pageNumber ?? selectedStock.serialNumber,
      name, unit: selectedStock.unit ?? "", balance: actualBalance, existing,
      movements: shareableMovements([...(selectedStock.movements ?? []), movement]) });
    form.reset();
    if (opening) toast({ title: "تم حفظ الرصيد الافتتاحي" });
  }

  const updateItem = (id: string, field: keyof InventoryItem, value: string | number) => {
    save(
      items.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };

        if (field === "actualBalance" || field === "existing") {
          const diff = Number(updated.existing) - Number(updated.actualBalance);
          updated.shortage = diff < 0 ? Math.abs(diff) : 0;
          updated.surplus = diff > 0 ? diff : 0;
          updated.disposalQuantity = getInitialDisposalQuantity(updated.existing, updated.shortage, updated.disposalQuantity);
        }

        if (field === "disposalQuantity") {
          updated.disposalQuantity = getInitialDisposalQuantity(updated.existing, updated.shortage, Number(value));
        }

        if (field === "unitPrice" || field === "shortage") {
          updated.totalPrice = Number(updated.shortage) * Number(updated.unitPrice);
        }

        return updated;
      })
    );
  };

  const removeItem = (id: string) => {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    save(items.filter((entry) => entry.id !== id).map((entry) => ({
      ...entry, pageNumber: entry.pageNumber ?? entry.serialNumber,
    })));
    if (userId === "anonymous") return;
    try {
      enqueueRegisterDeletion(userId, category.id, item.pageNumber ?? item.serialNumber);
      void flushRegisterPages(userId).catch(() => {});
    } catch {
      toast({ title: "أعد إرسال السجلات الحالية لمزامنة الحذف مع المديرية", variant: "destructive" });
    }
  };

  const saveCurrentInventoryList = () => {
    if (items.length === 0) {
      toast({ title: "لا توجد بيانات للحفظ", variant: "destructive" });
      return;
    }
    const record: InventoryRecord = {
      id: generateId(),
      savedAt: format(new Date(), "yyyy/MM/dd"),
      categoryId: category.id,
      categoryLabel: category.label,
      items: items.map((item) => ({ ...item, id: generateId() })),
    };
    const updated = [record, ...records];
    setRecords(updated);
    saveInventoryRecords(userId, category.id, updated);
    toast({ title: "تم حفظ قائمة الجرد" });
  };

  const restoreInventoryRecord = (recordId: string) => {
    const record = records.find((entry) => entry.id === recordId);
    if (!record) return;
    save(record.items.map((item) => ({ ...item, id: generateId() })));
    toast({ title: "تم تحميل قائمة الجرد المحفوظة" });
  };

  const deleteInventoryRecord = (recordId: string) => {
    if (!window.confirm("هل تريد شطب هذه القائمة المحفوظة؟")) return;
    const updated = records.filter((record) => record.id !== recordId);
    setRecords(updated);
    saveInventoryRecords(userId, category.id, updated);
    toast({ title: "تم شطب قائمة الجرد" });
  };

  const moveItemToDisposal = (item: InventoryItem) => {
    if (!item.itemName.trim()) {
      toast({ title: "أدخل اسم المادة أولاً", variant: "destructive" });
      return;
    }

    const quantityToDispose = getInitialDisposalQuantity(item.existing, item.shortage, item.disposalQuantity);
    if (quantityToDispose <= 0) {
      toast({ title: "لا توجد كمية متاحة للإتلاف", variant: "destructive" });
      return;
    }

    const queue = loadInventoryDisposalQueue(userId);
    queue.push({
      sourceCategoryId: category.id,
      sourceCategoryLabel: category.label,
      sourceItemId: item.id,
      itemName: item.itemName,
      grade: "",
      unitPrice: item.unitPrice || 0,
      quantityNum: quantityToDispose,
    });
    saveInventoryDisposalQueue(userId, queue);

    // Immediately deduct from inventory
    save(
      items.map((inv) => {
        if (inv.id !== item.id) return inv;
        const nextExisting = Math.max(0, inv.existing - quantityToDispose);
        const nextActualBalance = Math.max(0, inv.actualBalance - quantityToDispose);
        const diff = nextExisting - nextActualBalance;
        return {
          ...inv,
          existing: nextExisting,
          actualBalance: nextActualBalance,
          shortage: diff < 0 ? Math.abs(diff) : 0,
          surplus: diff > 0 ? diff : 0,
          disposalQuantity: 0,
        };
      })
    );

    toast({ title: `تم ترحيل ${quantityToDispose} من "${item.itemName}" وخصمها من الجرد` });
  };

  const moveAllShortagesToDisposal = () => {
    const candidates = items.filter((item) => item.itemName.trim() && getInitialDisposalQuantity(item.existing, item.shortage, item.disposalQuantity) > 0);
    if (candidates.length === 0) {
      toast({ title: "لا توجد مواد قابلة للترحيل", variant: "destructive" });
      return;
    }

    const queue = loadInventoryDisposalQueue(userId);
    const updatedItems = [...items];
    candidates.forEach((item) => {
      const qty = getInitialDisposalQuantity(item.existing, item.shortage, item.disposalQuantity);
      queue.push({
        sourceCategoryId: category.id,
        sourceCategoryLabel: category.label,
        sourceItemId: item.id,
        itemName: item.itemName,
        grade: "",
        unitPrice: item.unitPrice || 0,
        quantityNum: qty,
      });
      // Deduct from inventory
      const idx = updatedItems.findIndex(i => i.id === item.id);
      if (idx >= 0) {
        const inv = updatedItems[idx];
        const nextExisting = Math.max(0, inv.existing - qty);
        const nextActualBalance = Math.max(0, inv.actualBalance - qty);
        const diff = nextExisting - nextActualBalance;
        updatedItems[idx] = {
          ...inv,
          existing: nextExisting,
          actualBalance: nextActualBalance,
          shortage: diff < 0 ? Math.abs(diff) : 0,
          surplus: diff > 0 ? diff : 0,
          disposalQuantity: 0,
        };
      }
    });
    saveInventoryDisposalQueue(userId, queue);
    save(updatedItems);
    toast({ title: `تم ترحيل ${candidates.length} مادة وخصمها من الجرد` });
  };

  async function exportRegister(type: "excel" | "word", empty = false) {
    try {
      const title = (empty ? "نموذج فارغ - " : "") + category.label + " - " + schoolName;
      await exportSchoolRegister(title, empty ? [] : items.map((item) => ({
        pageNumber: item.pageNumber ?? item.serialNumber, itemName: item.itemName, unit: item.unit ?? "",
        actualBalance: item.actualBalance, existing: item.existing, unitPrice: item.unitPrice,
        movements: item.movements ?? [],
      })), type, { school: schoolName, directorate: directorateName, register: category.label });
    } catch {
      toast({ title: "تعذر تصدير السجل", variant: "destructive" });
    }
  }

  function importRegister(rows: string[][]) {
    const imported = readSchoolRegisterRows(rows);
    if (!imported) return false;
    if (!imported.length) throw new Error("لا توجد صفحات مدخلة في النموذج");
    const pages = new Map(items.map((item) => [item.pageNumber ?? item.serialNumber, item]));
    if (imported.some((page) => pages.has(page.pageNumber)) &&
      !window.confirm("الملف يحتوي أرقام صفحات موجودة. هل تريد استبدال بيانات هذه الصفحات وحركاتها؟")) return true;
    for (const page of imported) {
      const prior = pages.get(page.pageNumber);
      const shortage = Math.max(0, page.actualBalance - page.existing);
      const surplus = Math.max(0, page.existing - page.actualBalance);
      pages.set(page.pageNumber, { ...page, id: prior?.id ?? generateId(), serialNumber: page.pageNumber,
        shortage, surplus, totalPrice: page.unitPrice * shortage,
        disposalQuantity: getInitialDisposalQuantity(page.existing, shortage, prior?.disposalQuantity),
      });
    }
    save([...pages.values()].map((item) => ({ ...item, pageNumber: item.pageNumber ?? item.serialNumber })));
    toast({ title: "تم استيراد " + imported.length + " صفحة مع حركاتها",
      description: "لمزامنة الصفحات المستوردة، أرسل السجلات الحالية من تقارير المديرية." });
    return true;
  }

  /** Extract rows from Word file and open mapping dialog */
  const importWord = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const zip = new PizZip(arrayBuffer);
      const xml = zip.file("word/document.xml")?.asText();
      if (!xml) throw new Error("ملف Word غير صالح");

      const document = new DOMParser().parseFromString(xml, "application/xml");
      const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
      const allRows = [...document.getElementsByTagNameNS(ns, "tr")].map((row) =>
        [...row.getElementsByTagNameNS(ns, "tc")].map((cell) =>
          [...cell.getElementsByTagNameNS(ns, "t")].map((part) => part.textContent).join("").trim()
        )).filter((row) => row.some(Boolean));
      if (importRegister(allRows)) return;
      if (!allRows.length) throw new Error("لم يتم العثور على بيانات");

      // Find header row (first row with content) and use it as columns
      const headerRow = allRows[0];
      const dataRows = allRows.slice(1).filter(row => !row.every(c => !c));

      // Normalize column count
      const maxCols = Math.max(headerRow.length, ...dataRows.map(r => r.length));
      const normalizedHeader = Array.from({ length: maxCols }, (_, i) => headerRow[i] || `عمود ${i + 1}`);
      const normalizedData = dataRows.map(row => Array.from({ length: maxCols }, (_, i) => row[i] || ""));

      setMappingColumns(normalizedHeader);
      setMappingPreview(normalizedData.slice(0, 3));
      setMappingAllRows(normalizedData);
      setMappingOpen(true);
    } catch (error) {
      toast({ title: "خطأ في قراءة الملف", description: String(error), variant: "destructive" });
    } finally {
      if (wordInputRef.current) wordInputRef.current.value = "";
    }
  };

  /** Extract rows from Excel file and open mapping dialog */
  const importExcel = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet) throw new Error("لا يوجد بيانات في ملف Excel");

      const getCellText = (row: ExcelJS.Row, colIndex: number) => {
        const raw = row.getCell(colIndex).value as any;
        if (raw === null || raw === undefined) return "";
        if (raw instanceof Date) return raw.toISOString().slice(0, 10);
        if (Array.isArray(raw?.richText)) return row.getCell(colIndex).text;
        if (typeof raw === "object" && raw.result !== undefined && raw.result !== null) return String(raw.result);
        if (typeof raw === "object" && raw.text !== undefined && raw.text !== null) return String(raw.text);
        return String(raw);
      };

      const worksheetRows = (source: ExcelJS.Worksheet) => {
        const rows: string[][] = [];
        source.eachRow((row) => {
          const cells = Array.from({ length: source.columnCount }, (_, index) => getCellText(row, index + 1));
          if (cells.some(Boolean)) rows.push(cells);
        });
        return rows;
      };
      const firstSheet = worksheetRows(sheet);
      const allRows = isFormattedRegister(firstSheet) ? workbook.worksheets.flatMap(worksheetRows) : firstSheet;

      if (allRows.length === 0) throw new Error("لم يتم العثور على بيانات");

      if (importRegister(allRows)) return;

      // Find header row
      let headerIdx = 0;
      for (let i = 0; i < allRows.length; i++) {
        const rowText = allRows[i].join(" ");
        if (rowText.includes("اسم") || rowText.includes("اللوازم") || rowText.includes("الكمية") || rowText.includes("السعر") || rowText.includes("الرقم")) {
          headerIdx = i;
          break;
        }
      }

      const headerRow = allRows[headerIdx];
      const dataRows = allRows.slice(headerIdx + 1).filter(row => !row.every(c => !c) && !shouldSkipRow(row));

      const maxCols = Math.max(headerRow.length, ...dataRows.map(r => r.length));
      const normalizedHeader = Array.from({ length: maxCols }, (_, i) => headerRow[i] || `عمود ${i + 1}`);
      const normalizedData = dataRows.map(row => Array.from({ length: maxCols }, (_, i) => row[i] || ""));

      setMappingColumns(normalizedHeader);
      setMappingPreview(normalizedData.slice(0, 5));
      setMappingAllRows(normalizedData);
      setMappingOpen(true);
    } catch (error) {
      toast({ title: "خطأ في قراءة الملف", description: String(error), variant: "destructive" });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  /** Handle confirmed mapping from the dialog */
  const handleMappingConfirm = (result: ImportMappingResult) => {
    const { mapping, combinedFields } = result;
    const importedItems: InventoryItem[] = [];

    const getValue = (row: string[], fieldKey: string): string => {
      if (combinedFields?.[fieldKey]) {
        const { dinarCol, filsCol } = combinedFields[fieldKey];
        const d = toNumber(row[dinarCol]);
        const f = toNumber(row[filsCol]);
        return String(d + f / 1000);
      }
      if (mapping[fieldKey] !== undefined) return row[mapping[fieldKey]] || "";
      return "";
    };

    for (const row of mappingAllRows) {
      if (shouldSkipRow(row)) continue;

      const itemName = getValue(row, "itemName").trim();
      if (!itemName) continue;
      if (itemName.includes("اللوازم") || itemName.includes("السعر") || itemName.includes("لجنة")) continue;

      const actualBalance = toNumber(getValue(row, "actualBalance"));
      const existing = toNumber(getValue(row, "existing"));
      let shortage = toNumber(getValue(row, "shortage"));
      let surplus = toNumber(getValue(row, "surplus"));
      const unitPrice = toNumber(getValue(row, "unitPrice"));
      let totalPrice = toNumber(getValue(row, "totalPrice"));

      if (!shortage && !surplus && actualBalance && existing) {
        const diff = existing - actualBalance;
        shortage = diff < 0 ? Math.abs(diff) : 0;
        surplus = diff > 0 ? diff : 0;
      }
      if (!totalPrice) totalPrice = unitPrice * shortage;

      importedItems.push({
        id: generateId(),
        serialNumber: importedItems.length + 1,
        itemName,
        actualBalance,
        existing,
        shortage,
        surplus,
        unitPrice,
        totalPrice,
        disposalQuantity: getInitialDisposalQuantity(existing, shortage),
      });
    }

    if (importedItems.length === 0) {
      toast({ title: "لم يتم العثور على بيانات قابلة للاستيراد", variant: "destructive" });
      return;
    }

    save(importedItems);
    toast({ title: "تم الاستيراد", description: `تم استيراد ${importedItems.length} عنصر بنجاح` });
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <h3 className="font-semibold flex items-center gap-2">
          <span>{category.icon}</span>
          سجل {category.label}
          <span className="text-muted-foreground text-sm">({items.length} صفحة)</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
            <FileUp className="w-4 h-4 ml-1" /> استيراد Excel
          </Button>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={importExcel} />

          <Button size="sm" variant="outline" onClick={() => void exportRegister("excel", true)}>
            <FileDown className="w-4 h-4 ml-1" /> نموذج Excel فارغ
          </Button>

          <Button size="sm" variant="outline" onClick={() => wordInputRef.current?.click()}>
            <FileUp className="w-4 h-4 ml-1" /> استيراد Word
          </Button>
          <input ref={wordInputRef} type="file" accept=".docx" className="hidden" onChange={importWord} />
          <Button size="sm" variant="outline" onClick={() => void exportRegister("word", true)}>نموذج Word فارغ</Button>

          <Button size="sm" variant="outline" onClick={() => void exportRegister("excel")} disabled={items.length === 0}>
            <FileDown className="w-4 h-4 ml-1" /> تصدير Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => void exportRegister("word")} disabled={items.length === 0}>
            <FileText className="w-4 h-4 ml-1" /> تصدير Word
          </Button>
          <Button size="sm" variant="outline" onClick={saveCurrentInventoryList} disabled={items.length === 0}>
            <Save className="w-4 h-4 ml-1" /> حفظ قائمة الجرد
          </Button>
          <Button size="sm" variant="outline" onClick={moveAllShortagesToDisposal} disabled={items.length === 0}>
            <ArrowRightLeft className="w-4 h-4 ml-1" /> ترحيل للإتلاف
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">في النموذج الفارغ، اكتب صفًا لكل حركة وكرّر رقم الصفحة وبيانات المادة لكل حركة تخصها.</p>

      <section className="mb-4 space-y-4 rounded-xl border bg-card p-4">
        <h3 className="font-bold text-primary">صفحات سجل {category.label}</h3>
        <details>
          <summary className="cursor-pointer text-sm font-semibold">إضافة صفحة مادة</summary>
          <form onSubmit={addStockPage} className="mt-3 grid items-end gap-3 md:grid-cols-4">
            <label className="text-sm">رقم الصفحة <Input key={nextPage} name="page" type="number" defaultValue={nextPage} min={1} required /></label>
            <label className="text-sm">اسم المادة <Input name="name" maxLength={250} required /></label>
            <label className="text-sm">الوحدة <Input name="unit" maxLength={60} required /></label>
            <Button size="sm">حفظ صفحة المادة</Button>
          </form>
        </details>
        {!selectedStock && <p className="text-sm text-muted-foreground">ما في صفحات في هذا السجل. أضف صفحة مادة أو استورد ملفًا.</p>}
        {selectedStock && <div className="grid gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <nav aria-label="صفحات المواد" className="max-h-64 space-y-1 overflow-auto rounded-lg border p-2 lg:max-h-[34rem]">
            {[...items].sort((a, b) => (a.pageNumber ?? a.serialNumber) - (b.pageNumber ?? b.serialNumber))
              .map((item) => <Button key={item.id} type="button" variant={selectedStock.id === item.id ? "secondary" : "ghost"}
                aria-current={selectedStock.id === item.id ? "page" : undefined}
                className="h-auto w-full justify-start gap-2 whitespace-normal py-2 text-start"
                onClick={() => setStockPage(item.id)}>
                <span className="shrink-0 tabular-nums">{item.pageNumber ?? item.serialNumber}</span>
                <span className="min-w-0 break-words">{item.itemName}</span>
              </Button>)}
          </nav>
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/40 p-4">
              <div>
                <p className="text-sm text-muted-foreground">صفحة {selectedStock.pageNumber ?? selectedStock.serialNumber}</p>
                <h4 className="break-words text-lg font-bold">{selectedStock.itemName}</h4>
              </div>
              <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <div><dt className="text-muted-foreground">الوحدة</dt><dd>{selectedStock.unit || "—"}</dd></div>
                <div><dt className="text-muted-foreground">الرصيد</dt><dd>{selectedStock.actualBalance}</dd></div>
                <div><dt className="text-muted-foreground">الموجود</dt><dd>{selectedStock.existing}</dd></div>
              </dl>
            </div>
            {canSetOpeningBalance && <details key={selectedStock.id + "/opening"} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-semibold">تسجيل رصيد افتتاحي</summary>
              <form onSubmit={(event) => addStockMovement(event, true)} className="mt-3 grid items-end gap-3 md:grid-cols-3">
                <label className="text-sm">تاريخ الرصيد <Input name="date" type="date" defaultValue={format(new Date(), "yyyy-MM-dd")} required /></label>
                <label className="text-sm">الكمية المتبقية <Input name="quantity" type="number" min="0.001" max="1000000000" step="0.001" required /></label>
                <Button size="sm">حفظ الرصيد الافتتاحي</Button>
              </form>
            </details>}
            <form key={selectedStock.id + "/movement"} onSubmit={(event) => addStockMovement(event)} className="grid items-end gap-3 md:grid-cols-3">
              <label className="text-sm">الحركة <select className="h-10 w-full rounded-md border bg-background px-2" name="direction">
                <option value="receive">استلام</option><option value="issue">إخراج</option>
              </select></label>
              <label className="text-sm">التاريخ <Input name="date" type="date" defaultValue={format(new Date(), "yyyy-MM-dd")} required /></label>
              <label className="text-sm">رقم مستند الإدخال أو الإخراج <Input name="reference" maxLength={150} required /></label>
              <label className="text-sm">الجهة المسلّمة أو المستلمة <Input name="party" maxLength={250} required /></label>
              <label className="text-sm">الكمية <Input name="quantity" type="number" min="0.001" max="1000000000" step="0.001" required /></label>
              <Button size="sm">تسجيل الحركة</Button>
            </form>
            <div className="overflow-auto">
              <table className="stock-register-table w-full text-sm">
                <thead><tr><th rowSpan={2}>التاريخ</th><th rowSpan={2}>رقم المستند</th><th rowSpan={2}>الجهة</th><th colSpan={3}>الكميات</th></tr>
                  <tr><th>مستلم</th><th>مصروف</th><th>رصيد</th></tr></thead>
                <tbody>{selectedStock.movements?.map((move) => <tr key={move.id}>
                  <td>{move.date}</td><td>{move.reference}</td><td>{move.party}</td>
                  <td>{move.direction === "receive" ? move.quantity : ""}</td><td>{move.direction === "issue" ? move.quantity : ""}</td><td>{move.balance}</td>
                </tr>)}</tbody>
              </table>
              {!selectedStock.movements?.length && <p className="mt-2 text-sm text-muted-foreground">لا توجد حركات مسجّلة لهذه الصفحة.</p>}
            </div>
            <details key={selectedStock.id + "/edit"} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-semibold">تعديل بيانات الصفحة والإتلاف</summary>
              <div className="mt-3 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <label className="text-sm">اسم المادة<Input value={selectedStock.itemName}
                  maxLength={250} onChange={(event) => updateItem(selectedStock.id, "itemName", event.target.value)} /></label>
                <label className="text-sm">الوحدة<Input value={selectedStock.unit ?? ""}
                  maxLength={60} onChange={(event) => updateItem(selectedStock.id, "unit", event.target.value)} /></label>
                <label className="text-sm">الرصيد الفعلي<Input type="number" min={0} step="0.001"
                  value={selectedStock.actualBalance} onChange={(event) => updateItem(selectedStock.id, "actualBalance", +event.target.value)} /></label>
                <label className="text-sm">الموجود<Input type="number" min={0} step="0.001"
                  value={selectedStock.existing} onChange={(event) => updateItem(selectedStock.id, "existing", +event.target.value)} /></label>
                <label className="text-sm">السعر الإفرادي<Input type="number" min={0} step="0.001"
                  value={selectedStock.unitPrice} onChange={(event) => updateItem(selectedStock.id, "unitPrice", +event.target.value)} /></label>
                <label className="text-sm">كمية الإتلاف<Input type="number" min={0} max={selectedStock.existing} step="0.001"
                  value={selectedStock.disposalQuantity} onChange={(event) => updateItem(selectedStock.id, "disposalQuantity", +event.target.value)} /></label>
              </div>
              <p className="my-3 text-sm text-muted-foreground">النقص {selectedStock.shortage} · الزيادة {selectedStock.surplus} · الإجمالي {selectedStock.totalPrice.toFixed(3)}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => shareRegisterPage({ category: category.id,
                  page: selectedStock.pageNumber ?? selectedStock.serialNumber, name: selectedStock.itemName.trim(),
                  unit: selectedStock.unit ?? "", balance: selectedStock.actualBalance, existing: selectedStock.existing,
                  movements: shareableMovements(selectedStock.movements) })}
                  disabled={!selectedStock.itemName.trim()}>مزامنة الصفحة مع المديرية</Button>
                <Button size="sm" variant="outline" onClick={() => moveItemToDisposal(selectedStock)}>ترحيل للإتلاف</Button>
                <Button size="sm" variant="destructive" onClick={() => {
                  if (window.confirm("هل أنت متأكد من شطب صفحة «" + selectedStock.itemName + "» وحركاتها من سجل المدرسة؟")) removeItem(selectedStock.id);
                }}>شطب الصفحة</Button>
              </div>
            </details>
          </div>
        </div>}
      </section>

      {/* Import Mapping Dialog */}
      <ImportMappingDialog
        open={mappingOpen}
        onClose={() => setMappingOpen(false)}
        onConfirm={handleMappingConfirm}
        fileColumns={mappingColumns}
        previewRows={mappingPreview}
        systemFields={INVENTORY_SYSTEM_FIELDS}
        templateKey={`inventory_${category.id}`}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2 cursor-pointer" onClick={() => setShowHistory((prev) => !prev)}>
            <History className="w-4 h-4" />
            قوائم الجرد المحفوظة ({records.length})
          </CardTitle>
        </CardHeader>
        {showHistory && (
          <CardContent className="space-y-2">
            {records.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد قوائم جرد محفوظة بعد.</p>
            ) : (
              records.map((record) => (
                <div key={record.id} className="border rounded-md p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">{record.categoryLabel}</p>
                    <p className="text-xs text-muted-foreground">{record.savedAt} • {record.items.length} مادة</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => restoreInventoryRecord(record.id)}>
                      <RefreshCw className="w-3.5 h-3.5 ml-1" /> تحميل
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => deleteInventoryRecord(record.id)}>
                      <Trash2 className="w-3.5 h-3.5 ml-1" /> شطب
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        )}
      </Card>
    </div>
  );
}

// ─── Disposal Section ───
function DisposalSection({
  userId,
  schoolName,
  directorateName,
  directorName,
  member1,
  member2,
}: {
  userId: string;
  schoolName: string;
  directorateName: string;
  directorName: string;
  member1: string;
  member2: string;
}) {
  const { toast } = useToast();
  const [records, setRecords] = useState<DisposalRecord[]>([]);
  const [items, setItems] = useState<DisposalItem[]>([]);
  const [category, setCategory] = useState(INVENTORY_CATEGORIES[0].id);
  const [committeeMember3, setCommitteeMember3] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [queuedInventoryCount, setQueuedInventoryCount] = useState(0);

  const disposalExcelInputRef = useRef<HTMLInputElement>(null);
  const disposalWordInputRef = useRef<HTMLInputElement>(null);

  // Import mapping dialog state
  const [dmOpen, setDmOpen] = useState(false);
  const [dmColumns, setDmColumns] = useState<string[]>([]);
  const [dmPreview, setDmPreview] = useState<string[][]>([]);
  const [dmAllRows, setDmAllRows] = useState<string[][]>([]);

  const DISPOSAL_SYSTEM_FIELDS: SystemField[] = [
    { key: "itemName", label: "اسم الكتاب/المادة", required: true },
    { key: "pageNumber", label: "رقم صفحة السجل" },
    { key: "grade", label: "الصف" },
    { key: "editionDate", label: "تاريخ الطبعة" },
    { key: "quantityNum", label: "الكمية بالأرقام" },
    { key: "quantityWords", label: "الكمية بالحروف" },
    { key: "unitPrice", label: "السعر الافرادي", allowDinarFilsCombine: true },
    { key: "totalPrice", label: "السعر الاجمالي", allowDinarFilsCombine: true },
    { key: "entryDate", label: "تاريخ الادخال" },
    { key: "reason", label: "سبب الاتلاف" },
  ];

  useEffect(() => {
    const loadData = async () => {
      const lan = getElectronLanHelper();
      let lanClient = false;
      if (lan) {
        try {
          const conn = await lan.isConnected();
          lanClient = conn?.connected && conn?.mode === 'client';
        } catch {}
      }

      if (lanClient && lan) {
        try {
          const dispKey = `${DISPOSAL_STORAGE_KEY}_${userId}`;
          const queueKey = `${INVENTORY_DISPOSAL_QUEUE_KEY}_${userId}`;
          const dispResult = await lan.getData(dispKey);
          const queueResult = await lan.getData(queueKey);
          if (dispResult?.success && dispResult.data) {
            setRecords(dispResult.data);
            localStorage.setItem(dispKey, JSON.stringify(dispResult.data));
          } else {
            setRecords(loadDisposals(userId));
          }
          const queueData = queueResult?.success && queueResult.data ? queueResult.data : loadInventoryDisposalQueue(userId);
          setQueuedInventoryCount(Array.isArray(queueData) ? queueData.length : 0);
          return;
        } catch {}
      }
      setRecords(loadDisposals(userId));
      setQueuedInventoryCount(loadInventoryDisposalQueue(userId).length);
    };
    loadData();
  }, [userId]);

  const parseDisposalCells = (cells: string[]): Omit<DisposalItem, "id" | "serialNumber"> | null => {
    const values = cells.map((cell) => cell.trim());
    if (values.every((value) => !value)) return null;

    const rowText = values.join(" ");
    if (
      rowText.includes("لجنة الإتلاف") ||
      rowText.includes("مدير المدرسة") ||
      rowText.includes("الاسم:") ||
      rowText.includes("التوقيع") ||
      rowText.includes("التاريخ") ||
      rowText.includes("سبب الاتلاف")
    ) {
      return null;
    }

    // Official format with split دينار/فلس (13 columns)
    if (values.length >= 13 && values[10]) {
      const totalPrice = toNumber(values[2]) + toNumber(values[3]) / 1000;
      const unitPrice = toNumber(values[4]) + toNumber(values[5]) / 1000;
      return {
        pageNumber: values[11] || "",
        itemName: values[10] || "",
        grade: values[9] || "",
        editionDate: values[8] || "",
        quantityNum: toNumber(values[7]) || 0,
        quantityWords: values[6] || "",
        unitPrice,
        totalPrice,
        entryDate: values[1] || "",
        reason: values[0] || "الغاء مادة",
      };
    }

    // Generic format (11 columns)
    if (values.length >= 11 && values[2]) {
      return {
        pageNumber: values[1] || "",
        itemName: values[2] || "",
        grade: values[3] || "",
        editionDate: values[4] || "",
        quantityNum: toNumber(values[5]) || 0,
        quantityWords: values[6] || "",
        unitPrice: toNumber(values[7]),
        totalPrice: toNumber(values[8]),
        entryDate: values[9] || "",
        reason: values[10] || "الغاء مادة",
      };
    }

    return null;
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: generateId(),
        serialNumber: prev.length + 1,
        pageNumber: "",
        itemName: "",
        grade: "",
        editionDate: "",
        quantityNum: 1,
        quantityWords: "",
        unitPrice: 0,
        totalPrice: 0,
        entryDate: "",
        reason: "الغاء مادة",
      },
    ]);
  };

  const updateItem = (id: string, field: keyof DisposalItem, value: string | number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (field === "unitPrice" || field === "quantityNum") {
          updated.totalPrice = Number(updated.quantityNum) * Number(updated.unitPrice);
        }
        return updated;
      })
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id).map((item, idx) => ({ ...item, serialNumber: idx + 1 })));
  };

  /** Extract rows from Excel and show mapping dialog */
  const importDisposalExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet) throw new Error("لا يوجد شيت في ملف Excel");

      const getCellText = (row: any, colIndex: number) => {
        const raw = row.getCell(colIndex).value as any;
        if (raw === null || raw === undefined) return "";
        if (typeof raw === "object" && raw.result !== undefined && raw.result !== null) return String(raw.result);
        if (typeof raw === "object" && raw.text !== undefined && raw.text !== null) return String(raw.text);
        return String(raw);
      };

      const worksheetRows = (source: ExcelJS.Worksheet) => {
        const rows: string[][] = [];
        source.eachRow((row) => {
          const cells = Array.from({ length: source.columnCount }, (_, index) => getCellText(row, index + 1));
          if (cells.some(Boolean)) rows.push(cells);
        });
        return rows;
      };
      const firstSheet = worksheetRows(sheet);
      const allRows = isFormattedRegister(firstSheet) ? workbook.worksheets.flatMap(worksheetRows) : firstSheet;

      if (allRows.length === 0) throw new Error("لم يتم العثور على بيانات");

      let headerIdx = 0;
      for (let i = 0; i < allRows.length; i++) {
        const rowText = allRows[i].join(" ");
        if (rowText.includes("اسم") || rowText.includes("الكمية") || rowText.includes("السعر") || rowText.includes("الرقم")) {
          headerIdx = i;
          break;
        }
      }

      const headerRow = allRows[headerIdx];
      const dataRows = allRows.slice(headerIdx + 1).filter(row => !row.every(c => !c) && !shouldSkipRow(row));
      const maxCols = Math.max(headerRow.length, ...dataRows.map(r => r.length));
      const normalizedHeader = Array.from({ length: maxCols }, (_, i) => headerRow[i] || `عمود ${i + 1}`);
      const normalizedData = dataRows.map(row => Array.from({ length: maxCols }, (_, i) => row[i] || ""));

      setDmColumns(normalizedHeader);
      setDmPreview(normalizedData.slice(0, 5));
      setDmAllRows(normalizedData);
      setDmOpen(true);
    } catch (error) {
      toast({ title: "خطأ في قراءة الملف", description: String(error), variant: "destructive" });
    }

    if (disposalExcelInputRef.current) disposalExcelInputRef.current.value = "";
  };

  /** Extract rows from Word and show mapping dialog */
  const importDisposalWord = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const zip = new PizZip(await file.arrayBuffer());
      const xml = zip.file("word/document.xml")?.asText();
      if (!xml) throw new Error("ملف Word غير صالح");

      const allRows: string[][] = [];
      const rowMatches = xml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) || [];

      for (const rowXml of rowMatches) {
        const cellMatches = rowXml.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) || [];
        const cells = cellMatches.map((cellXml) => {
          const textParts = cellXml.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || [];
          return textParts.map((part) => part.replace(/<[^>]*>/g, "")).join("").trim();
        });
        if (cells.some(c => c)) allRows.push(cells);
      }

      if (allRows.length === 0) throw new Error("لم يتم العثور على بيانات");

      // Find header row
      let headerIdx = 0;
      for (let i = 0; i < allRows.length; i++) {
        const rowText = allRows[i].join(" ");
        if (rowText.includes("اسم") || rowText.includes("الكمية") || rowText.includes("السعر") || rowText.includes("الرقم")) {
          headerIdx = i;
          break;
        }
      }

      const headerRow = allRows[headerIdx];
      const dataRows = allRows.slice(headerIdx + 1).filter(row => !row.every(c => !c) && !shouldSkipRow(row));
      const maxCols = Math.max(headerRow.length, ...dataRows.map(r => r.length));
      const normalizedHeader = Array.from({ length: maxCols }, (_, i) => headerRow[i] || `عمود ${i + 1}`);
      const normalizedData = dataRows.map(row => Array.from({ length: maxCols }, (_, i) => row[i] || ""));

      setDmColumns(normalizedHeader);
      setDmPreview(normalizedData.slice(0, 5));
      setDmAllRows(normalizedData);
      setDmOpen(true);
    } catch (error) {
      toast({ title: "خطأ في قراءة الملف", description: String(error), variant: "destructive" });
    }

    if (disposalWordInputRef.current) disposalWordInputRef.current.value = "";
  };

  /** Handle confirmed mapping from the dialog */
  const handleDisposalMappingConfirm = (result: ImportMappingResult) => {
    const { mapping, combinedFields } = result;
    const importedItems: DisposalItem[] = [];

    const getValue = (row: string[], fieldKey: string): string => {
      if (combinedFields?.[fieldKey]) {
        const { dinarCol, filsCol } = combinedFields[fieldKey];
        const d = toNumber(row[dinarCol]);
        const f = toNumber(row[filsCol]);
        return String(d + f / 1000);
      }
      if (mapping[fieldKey] !== undefined) return row[mapping[fieldKey]] || "";
      return "";
    };

    for (const row of dmAllRows) {
      if (shouldSkipRow(row)) continue;

      const itemName = getValue(row, "itemName").trim();
      if (!itemName) continue;
      if (itemName.includes("لجنة") || itemName.includes("التوقيع") || itemName.includes("اسم الكتاب")) continue;

      importedItems.push({
        id: generateId(),
        serialNumber: importedItems.length + 1,
        pageNumber: getValue(row, "pageNumber"),
        itemName,
        grade: getValue(row, "grade"),
        editionDate: getValue(row, "editionDate"),
        quantityNum: toNumber(getValue(row, "quantityNum")) || 1,
        quantityWords: getValue(row, "quantityWords"),
        unitPrice: toNumber(getValue(row, "unitPrice")),
        totalPrice: toNumber(getValue(row, "totalPrice")),
        entryDate: getValue(row, "entryDate"),
        reason: getValue(row, "reason") || "الغاء مادة",
      });
    }

    if (importedItems.length === 0) {
      toast({ title: "لم يتم العثور على بيانات قابلة للاستيراد", variant: "destructive" });
      return;
    }

    const final = importedItems.map(item => ({
      ...item,
      totalPrice: item.totalPrice || (item.quantityNum * item.unitPrice),
    }));

    setItems(final);
    toast({ title: "تم الاستيراد", description: `تم استيراد ${final.length} مادة بنجاح` });
  };

  const deleteRecord = (recordId: string) => {
    if (!window.confirm("هل تريد شطب/حذف قائمة الإتلاف هذه؟")) return;
    const updated = records.filter((record) => record.id !== recordId);
    setRecords(updated);
    saveDisposals(userId, updated);
    toast({ title: "تم شطب قائمة الإتلاف" });
  };

  const loadRecordForEditing = (record: DisposalRecord) => {
    setItems(record.items.map((item, idx) => ({ ...item, id: generateId(), serialNumber: idx + 1 })));
    setEditingRecordId(record.id);
    setCommitteeMember3(record.committeeMember3 || "");
    const cat = INVENTORY_CATEGORIES.find(c => c.label === record.category);
    if (cat) setCategory(cat.id);
    toast({ title: "تم تحميل القائمة للتعديل" });
  };

  const saveDisposal = () => {
    if (items.length === 0) {
      toast({ title: "خطأ", description: "أضف مواد للإتلاف", variant: "destructive" });
      return;
    }

    // Only sync inventory for NEW items (not when editing existing record)
    if (!editingRecordId) {
      const syncedCategories = new Set<string>();
      items.forEach((item) => {
        if (!item.sourceCategoryId || !item.sourceItemId || !item.quantityNum) return;
        const categoryItems = loadInventory(userId, item.sourceCategoryId);
        const updatedItems = categoryItems.map((inventoryItem) => {
          if (inventoryItem.id !== item.sourceItemId) return inventoryItem;
          const disposalQty = Math.min(Math.max(Number(item.quantityNum) || 0, 0), Math.max(0, inventoryItem.existing));
          const nextExisting = Math.max(0, inventoryItem.existing - disposalQty);
          const nextActualBalance = Math.max(0, inventoryItem.actualBalance - disposalQty);
          const diff = nextExisting - nextActualBalance;
          return {
            ...inventoryItem,
            existing: nextExisting,
            actualBalance: nextActualBalance,
            shortage: diff < 0 ? Math.abs(diff) : 0,
            surplus: diff > 0 ? diff : 0,
            disposalQuantity: getInitialDisposalQuantity(nextExisting, diff < 0 ? Math.abs(diff) : 0, inventoryItem.disposalQuantity),
          };
        });
        saveInventory(userId, item.sourceCategoryId, updatedItems);
        syncedCategories.add(item.sourceCategoryId);
      });
    }

    if (editingRecordId) {
      // Update existing record
      const updated = records.map(r => r.id === editingRecordId ? {
        ...r,
        items: [...items],
        committeeMember3,
        category: INVENTORY_CATEGORIES.find((c) => c.id === category)?.label || category,
      } : r);
      setRecords(updated);
      saveDisposals(userId, updated);
      setEditingRecordId(null);
    } else {
      const record: DisposalRecord = {
        id: generateId(),
        date: format(new Date(), "yyyy/MM/dd"),
        category: INVENTORY_CATEGORIES.find((c) => c.id === category)?.label || category,
        items: [...items],
        committeeMember1: member1,
        committeeMember2: member2,
        committeeMember3,
        directorName,
      };
      const updated = [record, ...records];
      setRecords(updated);
      saveDisposals(userId, updated);
    }
    setItems([]);
    toast({ title: editingRecordId ? "تم تحديث قائمة الإتلاف" : "تم حفظ قائمة الإتلاف بنجاح" });
  };

  const importQueuedInventory = () => {
    const queued = loadInventoryDisposalQueue(userId);
    if (queued.length === 0) {
      toast({ title: "لا توجد مواد مرحّلة من الجرد", variant: "destructive" });
      return;
    }

    const mapped = queued.map((queuedItem, idx) => ({
      id: generateId(),
      serialNumber: items.length + idx + 1,
      pageNumber: "",
      itemName: queuedItem.itemName,
      grade: queuedItem.grade || "",
      editionDate: "",
      quantityNum: queuedItem.quantityNum || 1,
      quantityWords: "",
      unitPrice: queuedItem.unitPrice || 0,
      totalPrice: (queuedItem.quantityNum || 1) * (queuedItem.unitPrice || 0),
      entryDate: format(new Date(), "yyyy-MM-dd"),
      reason: "الغاء مادة",
      sourceCategoryId: queuedItem.sourceCategoryId,
      sourceItemId: queuedItem.sourceItemId,
    }));

    setItems((prev) => [...prev, ...mapped].map((item, index) => ({ ...item, serialNumber: index + 1 })));
    if (queued[0]?.sourceCategoryId) {
      setCategory(queued[0].sourceCategoryId);
    }
    saveInventoryDisposalQueue(userId, []);
    setQueuedInventoryCount(0);
    toast({ title: `تم استيراد ${mapped.length} مادة من الجرد` });
  };

  const handleExportDocx = async (record: DisposalRecord) => {
    const docxItems: DisposalDocxItem[] = record.items.map((item) => ({
      serialNumber: item.serialNumber,
      pageNumber: item.pageNumber,
      itemName: item.itemName,
      grade: item.grade,
      editionDate: item.editionDate,
      quantityNum: item.quantityNum,
      quantityWords: item.quantityWords,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      entryDate: item.entryDate,
      reason: item.reason,
    }));
    await exportDisposalDocx({
      school: schoolName,
      directorate: directorateName,
      categoryLabel: record.category,
      items: docxItems,
      directorName: record.directorName,
      committeeMember1: record.committeeMember1,
      committeeMember2: record.committeeMember2,
      committeeMember3: record.committeeMember3,
      date: record.date,
    });
    toast({ title: "تم تصدير قائمة الإتلاف (Word)" });
  };

  const exportDisposalExcel = async (record: DisposalRecord) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("قائمة إتلاف");
    ws.views = [{ rightToLeft: true }];

    ws.addRow([`${schoolName} - قائمة إتلاف - ${record.category}`]);
    ws.mergeCells(1, 1, 1, 11);
    ws.getRow(1).getCell(1).font = { name: FONT_NAME, bold: true, size: 16 };
    ws.getRow(1).getCell(1).alignment = { horizontal: "center" };
    ws.addRow([`التاريخ: ${record.date}`]);
    ws.addRow([]);

    const hRow = ws.addRow(["الرقم", "رقم صفحة السجل", "اسم الكتاب", "الصف", "تاريخ الطبعة", "الكمية بالأرقام", "الكمية بالحروف", "السعر الافرادي (دينار/فلس)", "السعر الاجمالي (دينار/فلس)", "تاريخ الادخال", "سبب الاتلاف"]);
    hRow.eachCell((c) => {
      c.font = { name: FONT_NAME, bold: true, size: 12, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF8B0000" } };
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
    });

    record.items.forEach((item) => {
      const unitLabel = `${item.unitPrice.toFixed(3)} (${getCurrencyBreakdownLabel(item.unitPrice)})`;
      const totalLabel = `${item.totalPrice.toFixed(3)} (${getCurrencyBreakdownLabel(item.totalPrice)})`;
      const row = ws.addRow([
        item.serialNumber,
        item.pageNumber,
        item.itemName,
        item.grade,
        item.editionDate,
        item.quantityNum,
        item.quantityWords,
        unitLabel,
        totalLabel,
        item.entryDate,
        item.reason,
      ]);
      row.eachCell((c) => {
        c.font = { name: FONT_NAME, size: 12 };
        c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        c.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
      });
    });

    ws.addRow([]);
    ws.addRow([`لجنة الإتلاف:`]);
    ws.addRow([`مدير المدرسة: ${record.directorName}`]);
    ws.addRow([`عضو: ${record.committeeMember1}`]);
    ws.addRow([`عضو: ${record.committeeMember2}`]);
    ws.addRow([`عضو: ${record.committeeMember3}`]);

    ws.columns.forEach((col) => {
      col.width = 18;
    });
    ws.getColumn(3).width = 28;

    const buffer = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `قائمة_إتلاف_${record.category}_${record.date}.xlsx`);
  };

  const exportEmptyDisposalTemplate = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("نموذج إتلاف فارغ");
    ws.views = [{ rightToLeft: true, state: "frozen", ySplit: 1 }];
    const headers = ["الرقم", "رقم صفحة السجل", "اسم الكتاب/المادة", "الصف", "تاريخ الطبعة", "الكمية بالأرقام", "الكمية بالحروف", "السعر الافرادي", "السعر الاجمالي", "تاريخ الادخال", "سبب الاتلاف"];
    const headerRow = ws.addRow(headers);
    headerRow.height = 34;
    headerRow.eachCell((cell) => {
      cell.font = { name: FONT_NAME, bold: true, size: 12, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF8B0000" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
    });
    for (let index = 1; index <= 30; index += 1) {
      const row = ws.addRow([index, "", "", "", "", "", "", "", "", "", ""]);
      row.height = 24;
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.font = { name: FONT_NAME, size: 12, color: { argb: "FF0000FF" } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
      });
    }
    [8, 15, 28, 14, 16, 14, 18, 16, 16, 16, 24].forEach((width, index) => { ws.getColumn(index + 1).width = width; });
    const buffer = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), "نموذج_إتلاف_فارغ.xlsx");
    toast({ title: "تم تصدير نموذج الإتلاف الفارغ" });
  };

  return (
    <div className="space-y-4" dir="rtl">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-destructive" />
            إنشاء قائمة إتلاف جديدة
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>التصنيف</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {INVENTORY_CATEGORIES.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.icon} {c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>عضو لجنة إضافي</Label>
              <Input value={committeeMember3} onChange={e => setCommitteeMember3(e.target.value)} placeholder="اسم العضو الثالث" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="font-bold">المواد المراد إتلافها</Label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => disposalExcelInputRef.current?.click()}>
                <FileUp className="w-4 h-4 ml-1" /> استيراد Excel
              </Button>
              <input
                ref={disposalExcelInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={importDisposalExcel}
              />
              <Button size="sm" variant="outline" onClick={exportEmptyDisposalTemplate}>
                <FileDown className="w-4 h-4 ml-1" /> نموذج فارغ
              </Button>
              <Button size="sm" variant="outline" onClick={() => disposalWordInputRef.current?.click()}>
                <FileUp className="w-4 h-4 ml-1" /> استيراد Word
              </Button>
              <input
                ref={disposalWordInputRef}
                type="file"
                accept=".docx"
                className="hidden"
                onChange={importDisposalWord}
              />
              <Button size="sm" variant="outline" onClick={importQueuedInventory} disabled={queuedInventoryCount === 0}>
                <ArrowRightLeft className="w-4 h-4 ml-1" />
                من الجرد ({queuedInventoryCount})
              </Button>
              <Button size="sm" onClick={addItem}>
                <Plus className="w-4 h-4 ml-1" /> إضافة مادة
              </Button>
            </div>
          </div>

          {items.length > 0 && (
            <div className="border rounded-lg overflow-auto max-h-[600px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[50px] text-center text-sm">م</TableHead>
                    <TableHead className="min-w-[100px] text-center text-sm">رقم الصفحة</TableHead>
                    <TableHead className="min-w-[220px] text-sm">اسم الكتاب/المادة</TableHead>
                    <TableHead className="min-w-[120px] text-sm">الصف</TableHead>
                    <TableHead className="min-w-[130px] text-center text-sm">تاريخ الطبعة</TableHead>
                    <TableHead className="min-w-[100px] text-center text-sm">الكمية</TableHead>
                    <TableHead className="min-w-[150px] text-sm">الكمية بالحروف</TableHead>
                    <TableHead className="min-w-[200px] text-center text-sm">السعر الافرادي</TableHead>
                    <TableHead className="min-w-[200px] text-center text-sm">السعر الاجمالي</TableHead>
                    <TableHead className="min-w-[130px] text-center text-sm">تاريخ الادخال</TableHead>
                    <TableHead className="min-w-[150px] text-sm">سبب الاتلاف</TableHead>
                    <TableHead className="min-w-[50px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map(item => {
                    const unitSplit = splitToDinarFils(item.unitPrice);
                    const totalSplit = splitToDinarFils(item.totalPrice);
                    return (
                    <TableRow key={item.id}>
                      <TableCell className="text-center text-base font-semibold py-3">{item.serialNumber}</TableCell>
                      <TableCell>
                        <Input value={item.pageNumber} onChange={e => updateItem(item.id, "pageNumber", e.target.value)} className="h-11 text-center min-w-[80px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input value={item.itemName} onChange={e => updateItem(item.id, "itemName", e.target.value)} className="h-11 min-w-[200px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input value={item.grade} onChange={e => updateItem(item.id, "grade", e.target.value)} className="h-11 min-w-[100px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input type="date" value={item.editionDate} onChange={e => updateItem(item.id, "editionDate", e.target.value)} className="h-11 text-center min-w-[120px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input type="number" min={0} value={item.quantityNum} onChange={e => updateItem(item.id, "quantityNum", Number(e.target.value))} className="h-11 text-center min-w-[80px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input value={item.quantityWords} onChange={e => updateItem(item.id, "quantityWords", e.target.value)} className="h-11 min-w-[130px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input type="number" min={0} step={0.001} value={item.unitPrice} onChange={e => updateItem(item.id, "unitPrice", Number(e.target.value))} className="h-11 text-center min-w-[160px] text-base" placeholder="مثال: 12.500" />
                        <p className="text-sm text-muted-foreground text-center mt-1 whitespace-nowrap">
                          {item.unitPrice ? `${unitSplit.dinarText} دينار ${unitSplit.filsText} فلس` : "بالدينار.فلس"}
                        </p>
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="font-bold text-base py-1">{item.totalPrice ? item.totalPrice.toFixed(3) : ""}</div>
                        <p className="text-sm text-muted-foreground whitespace-nowrap">{item.totalPrice ? `${totalSplit.dinarText} دينار ${totalSplit.filsText} فلس` : "تلقائي"}</p>
                      </TableCell>
                      <TableCell>
                        <Input type="date" value={item.entryDate} onChange={e => updateItem(item.id, "entryDate", e.target.value)} className="h-11 text-center min-w-[120px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Input value={item.reason} onChange={e => updateItem(item.id, "reason", e.target.value)} className="h-11 min-w-[130px] text-base" />
                      </TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => removeItem(item.id)} className="h-7 w-7 text-destructive">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )})}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="flex gap-2">
            <Button onClick={saveDisposal} disabled={items.length === 0}>
              <Save className="w-4 h-4 ml-2" /> {editingRecordId ? "تحديث قائمة الإتلاف" : "حفظ قائمة الإتلاف"}
            </Button>
            {editingRecordId && (
              <Button variant="outline" onClick={() => { setItems([]); setEditingRecordId(null); }}>
                إلغاء التعديل
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Import Mapping Dialog */}
      <ImportMappingDialog
        open={dmOpen}
        onClose={() => setDmOpen(false)}
        onConfirm={handleDisposalMappingConfirm}
        fileColumns={dmColumns}
        previewRows={dmPreview}
        systemFields={DISPOSAL_SYSTEM_FIELDS}
        templateKey="disposal"
      />

      {/* History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2 cursor-pointer" onClick={() => setShowHistory(!showHistory)}>
            <History className="w-5 h-5" />
            قوائم الإتلاف المحفوظة ({records.length})
          </CardTitle>
        </CardHeader>
        {showHistory && (
          <CardContent className="space-y-3">
            {records.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">لا توجد قوائم محفوظة</p>
            ) : (
              records.map(record => (
                <div key={record.id} className="border rounded-lg p-3 flex items-center justify-between">
                  <div>
                    <p className="font-medium">{record.category} - {record.date}</p>
                    <p className="text-sm text-muted-foreground">{record.items.length} مادة</p>
                    <p className="text-xs text-muted-foreground">
                      اللجنة: {record.committeeMember1} ، {record.committeeMember2}
                      {record.committeeMember3 ? ` ، ${record.committeeMember3}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => loadRecordForEditing(record)}>
                      <RefreshCw className="w-4 h-4 ml-1" /> تعديل
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleExportDocx(record)}>
                      <FileText className="w-4 h-4 ml-1" /> Word
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => exportDisposalExcel(record)}>
                      <FileDown className="w-4 h-4 ml-1" /> Excel
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => deleteRecord(record.id)}>
                      <Trash2 className="w-4 h-4 ml-1" /> شطب
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        )}
      </Card>
    </div>
  );
}

// ─── Admin Forms Section ───
function AdminFormsSection({ schoolName, directorName, userId }: { schoolName: string; directorName: string; userId: string }) {
  const { toast } = useToast();

  // Interrogation form
  const [interEmployeeName, setInterEmployeeName] = useState("");
  const [interSubject, setInterSubject] = useState("");
  const [interDetails, setInterDetails] = useState("");
  const [interJobTitle, setInterJobTitle] = useState("");
  const [interCategory, setInterCategory] = useState("");
  const [interDecision, setInterDecision] = useState<string>("عرضية");
  const [interAbsenceDate, setInterAbsenceDate] = useState<Date | undefined>();

  // Casual leave
  const [leaveEmployeeName, setLeaveEmployeeName] = useState("");
  const [leaveEmployeeNumber, setLeaveEmployeeNumber] = useState("");
  const [leaveJobTitle, setLeaveJobTitle] = useState("");
  const [leaveDirectorate, setLeaveDirectorate] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveStartDate, setLeaveStartDate] = useState<Date | undefined>();
  const [leaveEndDate, setLeaveEndDate] = useState<Date | undefined>();
  const [leaveDaysEntitled, setLeaveDaysEntitled] = useState("");
  const [leaveTotalThisYear, setLeaveTotalThisYear] = useState("");

  // Non-payment
  const [noPayName, setNoPayName] = useState("");
  const [noPayDate, setNoPayDate] = useState<Date | undefined>();
  const [noPayReason, setNoPayReason] = useState("");

  const handleInterrogation = async () => {
    if (!interEmployeeName.trim()) {
      toast({ title: "أدخل اسم الموظف", variant: "destructive" });
      return;
    }
    try {
      await fillInterrogationForm({
        school: schoolName,
        directorate: "",
        employeeName: interEmployeeName,
        category: interCategory,
        jobTitle: interJobTitle,
        previousPenalties: "",
        subject: interSubject,
        details: interDetails,
        directorName,
      });
      toast({ title: "تم تنزيل نموذج الاستجواب" });

      // Auto-save to absence tracker
      if (interAbsenceDate) {
        const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
        const absenceStorageKey = `teacher_absence_records_${userId}`;
        const absenceRecord = {
          id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          teacherName: interEmployeeName.trim(),
          date: format(interAbsenceDate, "yyyy/MM/dd"),
          dayName: DAYS_AR[interAbsenceDate.getDay()],
          absenceType: interDecision,
          notes: interSubject || "من نموذج الاستجواب",
          source: "interrogation",
        };
        try {
          const existing = JSON.parse(localStorage.getItem(absenceStorageKey) || "[]");
          const updated = [absenceRecord, ...existing];
          await lanSyncSave(absenceStorageKey, updated);
          toast({ title: "✅ تم رصد الغياب تلقائياً في تبويب الغياب" });
        } catch {}
      }
    } catch (e) {
      toast({ title: "خطأ", description: String(e), variant: "destructive" });
    }
  };

  const handleCasualLeave = async () => {
    if (!leaveEmployeeName.trim()) {
      toast({ title: "أدخل اسم الموظف", variant: "destructive" });
      return;
    }
    try {
      await fillCasualLeaveForm({
        school: schoolName,
        directorate: leaveDirectorate,
        employeeName: leaveEmployeeName,
        employeeNumber: leaveEmployeeNumber,
        jobTitle: leaveJobTitle,
        section: "",
        department: schoolName,
        leaveReason: leaveReason,
        deathRelation: "",
        otherReasons: leaveReason,
        daysEntitled: leaveDaysEntitled,
        totalLeavesThisYear: leaveTotalThisYear,
        startDate: leaveStartDate ? format(leaveStartDate, "yyyy/MM/dd") : "",
        endDate: leaveEndDate ? format(leaveEndDate, "yyyy/MM/dd") : "",
        notes: "",
        directorName,
      });
      toast({ title: "تم تنزيل نموذج الإجازة العرضية" });
    } catch (e) {
      toast({ title: "خطأ", description: String(e), variant: "destructive" });
    }
  };

  const handleNoPayment = async () => {
    if (!noPayName.trim()) {
      toast({ title: "أدخل اسم الموظف", variant: "destructive" });
      return;
    }
    try {
      await fillNoPaymentForm({
        school: schoolName,
        directorate: "",
        employeeName: noPayName,
        date: noPayDate ? format(noPayDate, "yyyy/MM/dd") : "",
        refNumber: "",
        reason: noPayReason,
        daysAbsent: "",
        directorName,
      });
      toast({ title: "تم تنزيل نموذج عدم الصرف" });
    } catch (e) {
      toast({ title: "خطأ", description: String(e), variant: "destructive" });
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* Interrogation */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">📋 نموذج استجواب</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label>اسم الموظف</Label>
              <Input value={interEmployeeName} onChange={e => setInterEmployeeName(e.target.value)} placeholder="الاسم الكامل من أربع مقاطع" />
            </div>
            <div className="space-y-1">
              <Label>الفئة / الدرجة</Label>
              <Input value={interCategory} onChange={e => setInterCategory(e.target.value)} placeholder="الفئة / الدرجة" />
            </div>
            <div className="space-y-1">
              <Label>الوظيفة</Label>
              <Input value={interJobTitle} onChange={e => setInterJobTitle(e.target.value)} placeholder="الوظيفة" />
            </div>
          </div>
          <div className="space-y-1">
            <Label>الموضوع</Label>
            <Input value={interSubject} onChange={e => setInterSubject(e.target.value)} placeholder="موضوع الاستفسار" />
          </div>
          <div className="space-y-1">
            <Label>التفاصيل</Label>
            <Textarea value={interDetails} onChange={e => setInterDetails(e.target.value)} rows={3} placeholder="تفاصيل المخالفة" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>قرار المدير (نوع الغياب)</Label>
              <Select value={interDecision} onValueChange={setInterDecision}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="عرضية">عرضية</SelectItem>
                  <SelectItem value="مرضية">مرضية</SelectItem>
                  <SelectItem value="عدم صرف">عدم صرف</SelectItem>
                  <SelectItem value="غير ذلك">غير ذلك</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>تاريخ الغياب</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-right h-9", !interAbsenceDate && "text-muted-foreground")}>
                    <CalendarIcon className="ml-2 h-4 w-4" />
                    {interAbsenceDate ? format(interAbsenceDate, "yyyy/MM/dd") : "اختر تاريخ الغياب"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={interAbsenceDate} onSelect={setInterAbsenceDate} />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <Button onClick={handleInterrogation}><FileDown className="w-4 h-4 ml-2" /> تنزيل نموذج الاستجواب وتسجيل الغياب</Button>
        </CardContent>
      </Card>

      {/* Casual Leave */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">🏖️ نموذج إجازة عرضية</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>اسم الموظف</Label>
              <Input value={leaveEmployeeName} onChange={e => setLeaveEmployeeName(e.target.value)} placeholder="الاسم الكامل" />
            </div>
            <div className="space-y-1">
              <Label>الرقم الوزاري</Label>
              <Input value={leaveEmployeeNumber} onChange={e => setLeaveEmployeeNumber(e.target.value)} placeholder="الرقم الوزاري" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label>المسمى الوظيفي</Label>
              <Input value={leaveJobTitle} onChange={e => setLeaveJobTitle(e.target.value)} placeholder="المسمى الوظيفي" />
            </div>
            <div className="space-y-1">
              <Label>المديرية</Label>
              <Input value={leaveDirectorate} onChange={e => setLeaveDirectorate(e.target.value)} placeholder="المديرية" />
            </div>
            <div className="space-y-1">
              <Label>سبب الإجازة</Label>
              <Input value={leaveReason} onChange={e => setLeaveReason(e.target.value)} placeholder="سبب الإجازة" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label>تاريخ ابتداء الإجازة</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-right h-9", !leaveStartDate && "text-muted-foreground")}>
                    <CalendarIcon className="ml-2 h-4 w-4" />
                    {leaveStartDate ? format(leaveStartDate, "yyyy/MM/dd") : "اختر التاريخ"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={leaveStartDate} onSelect={setLeaveStartDate} />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1">
              <Label>تاريخ انتهاء الإجازة</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-right h-9", !leaveEndDate && "text-muted-foreground")}>
                    <CalendarIcon className="ml-2 h-4 w-4" />
                    {leaveEndDate ? format(leaveEndDate, "yyyy/MM/dd") : "اختر التاريخ"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={leaveEndDate} onSelect={setLeaveEndDate} />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1">
              <Label>عدد الأيام المستحقة</Label>
              <Input value={leaveDaysEntitled} onChange={e => setLeaveDaysEntitled(e.target.value)} placeholder="عدد الأيام" />
            </div>
            <div className="space-y-1">
              <Label>مجموع الإجازات هذا العام</Label>
              <Input value={leaveTotalThisYear} onChange={e => setLeaveTotalThisYear(e.target.value)} placeholder="المجموع" />
            </div>
          </div>
          <Button onClick={handleCasualLeave}><FileDown className="w-4 h-4 ml-2" /> تنزيل نموذج الإجازة</Button>
        </CardContent>
      </Card>

      {/* Non-payment */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">🚫 نموذج عدم صرف</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>اسم الموظف</Label>
              <Input value={noPayName} onChange={e => setNoPayName(e.target.value)} placeholder="الاسم الكامل" />
            </div>
            <div className="space-y-1">
              <Label>التاريخ</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-right h-9", !noPayDate && "text-muted-foreground")}>
                    <CalendarIcon className="ml-2 h-4 w-4" />
                    {noPayDate ? format(noPayDate, "yyyy/MM/dd") : "اختر التاريخ"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={noPayDate} onSelect={setNoPayDate} />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>السبب</Label>
              <Input value={noPayReason} onChange={e => setNoPayReason(e.target.value)} placeholder="سبب التغيب" />
            </div>
          </div>
          <Button onClick={handleNoPayment}><FileDown className="w-4 h-4 ml-2" /> تنزيل نموذج عدم الصرف</Button>
        </CardContent>
      </Card>
    </div>
  );
}

function SecretaryStatistics({ userId, registers }: { userId: string; registers: RegisterCategory[] }) {
  const [pages, setPages] = useState<RegisterPage[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void collectRegisterPages(userId).then((result) => {
      if (active) setPages(result);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [userId]);

  if (error) return <p role="alert">تعذر قراءة السجلات. تحقق من اتصال الشبكة المدرسية وأعد فتح الإحصائيات.</p>;
  if (!pages) return <p role="status">جارٍ تحميل الإحصائيات…</p>;

  const data = [...registers, { id: "library", label: "المكتبة" }].map(({ id, label }) => {
    const entries = pages.filter((page) => page.category === id);
    return { name: label, pages: entries.length, balance: entries.reduce((sum, page) => sum + page.balance, 0) };
  });

  return <Card>
    <CardHeader>
      <CardTitle>إحصائيات سجلات السكرتير</CardTitle>
      <p className="text-sm text-muted-foreground">عدد صفحات المواد في كل سجل</p>
    </CardHeader>
    <CardContent className="space-y-4">
      <div dir="ltr" className="h-[340px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 12, left: 8, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" height={70} tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="pages" name="عدد الصفحات" fill="#16835d" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>السجل</TableHead><TableHead>عدد الصفحات</TableHead><TableHead>مجموع الرصيد</TableHead></TableRow></TableHeader>
        <TableBody>{data.map((entry) => <TableRow key={entry.name}>
          <TableCell>{entry.name}</TableCell><TableCell>{entry.pages}</TableCell><TableCell>{entry.balance}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </CardContent>
  </Card>;
}

// ─── Main Page ───
export default function SecretaryPage() {
  const { user, schoolName: authSchoolName } = useAuth();
  const { state } = useFinance();
  const userId = user?.id || "anonymous";
  const identity = useSchoolIdentity();
  const school = identity?.name || authSchoolName || state.schoolName || "المدرسة";
  const directorateName = state.directorateName || "";
  const directorName = state.directorName || "";
  const member1 = state.member1Name || "";
  const member2 = state.member2Name || "";

  const [mainTab, setMainTab] = useState("inventory");
  const [settings, setSettings] = useState<RegisterSettings>(emptyRegisterSettings);
  const [selectedRegister, setSelectedRegister] = useState(INVENTORY_CATEGORIES[0].id);
  const [savingRegisters, setSavingRegisters] = useState(true);
  const registers = activeRegisters(settings);
  const visibleRegister = registers.find(({ id }) => id === selectedRegister)?.id ?? registers[0]?.id ?? "";
  const { toast } = useToast();

  useEffect(() => {
    let active = true;
    setSavingRegisters(true);
    void lanLoad(registerSettingsKey(userId), emptyRegisterSettings).then((saved) => {
      if (active) { setSettings(saved); setSavingRegisters(false); }
    });
    return () => { active = false; };
  }, [userId]);

  async function updateRegisters(next: RegisterSettings, change?: { id: string; remove: boolean }) {
    setSavingRegisters(true);
    try {
      await lanSyncSave(registerSettingsKey(userId), next);
      setSettings(next);
      if (change && user) {
        if (change.remove) enqueueRegisterDeletion(user.id, change.id, 0);
        else {
          const pages = (await collectRegisterPages(user.id)).filter(({ category }) => category === change.id);
          for (const page of pages) enqueueRegisterPages(user.id, [page], false);
        }
        await flushRegisterPages(user.id);
        if (hasPendingRegisterPages(user.id)) toast({ title: "تغيير السجل بانتظار المزامنة مع المديرية" });
      }
    } catch {
      toast({ title: "راجع تقارير المديرية وأعد إرسال السجلات الحالية بعد حفظ التغييرات", variant: "destructive" });
    } finally {
      setSavingRegisters(false);
    }
  }

  function addRegister(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = String(new FormData(event.currentTarget).get("label") ?? "").trim().replace(/\s+/g, " ");
    if (!label || [...INVENTORY_CATEGORIES, ...settings.custom].some((entry) => entry.label === label) ||
      label === "سجل المكتبة" || label === "المكتبة") {
      toast({ title: "اكتب اسم سجل جديدًا", variant: "destructive" });
      return;
    }
    const id = "custom:" + label;
    void updateRegisters({ ...settings, custom: [...settings.custom, { id, label, icon: "📁" }] });
    setSelectedRegister(id);
    event.currentTarget.reset();
  }

  function removeRegister() {
    const entry = registers.find(({ id }) => id === visibleRegister);
    if (!entry || !window.confirm("حذف سجل " + entry.label + " من السجلات النشطة وإخفاء مواده من عرض سجلات المدرسة بالمديرية؟")) return;
    void updateRegisters({ ...settings, hidden: [...settings.hidden, entry.id] }, { id: entry.id, remove: true });
  }

  return (
    <AppLayout>
      <div className="space-y-6" dir="rtl">
        <div>
          <h1 className="text-2xl font-bold text-foreground">السكرتير</h1>
          <p className="text-muted-foreground text-sm">إدارة الجرد والإتلاف والنماذج الإدارية</p>
        </div>

        <Tabs value={mainTab} onValueChange={setMainTab}>
          <TabsList className="flex h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="inventory">📦 الجرد</TabsTrigger>
            <TabsTrigger value="statistics">الإحصائيات البيانية</TabsTrigger>
            <TabsTrigger value="disposal">🗑️ الإتلاف</TabsTrigger>
            <TabsTrigger value="absence">📋 الغياب</TabsTrigger>
            <TabsTrigger value="forms">📄 النماذج</TabsTrigger>
            {user && <TabsTrigger value="library">سجل المكتبة</TabsTrigger>}
            <TabsTrigger value="inventory-exchange">تقارير المديرية</TabsTrigger>
          </TabsList>

          <TabsContent value="statistics" className="mt-4">
            <SecretaryStatistics key={userId} userId={userId} registers={registers} />
          </TabsContent>
          <TabsContent value="inventory" className="mt-4">
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <form className="flex items-end gap-2" onSubmit={addRegister}>
                <label className="text-sm">اسم السجل الجديد<Input name="label" maxLength={60} required /></label>
                <Button disabled={savingRegisters}>إضافة سجل</Button>
              </form>
              <Button variant="outline" disabled={savingRegisters || !visibleRegister} onClick={removeRegister}>حذف السجل المحدد</Button>
              {settings.hidden.length > 0 && <details>
                <summary className="cursor-pointer text-sm">السجلات المحذوفة</summary>
                <ul className="mt-2 space-y-1">{[...INVENTORY_CATEGORIES, ...settings.custom]
                  .filter(({ id }) => settings.hidden.includes(id)).map(({ id, label }) => <li key={id}>
                    <Button size="sm" variant="outline" disabled={savingRegisters} onClick={() => {
                      setSelectedRegister(id);
                      void updateRegisters({ ...settings, hidden: settings.hidden.filter((entry) => entry !== id) }, { id, remove: false });
                    }}>استعادة {label}</Button>
                  </li>)}</ul>
              </details>}
            </div>
            {!registers.length && <p>ما في سجلات نشطة. أضف سجلًا أو استعد سجلًا محذوفًا.</p>}
            <Tabs value={visibleRegister} onValueChange={setSelectedRegister}>
              <TabsList className="flex flex-wrap h-auto gap-1">
                {registers.map((c) => (
                  <TabsTrigger key={c.id} value={c.id} className="text-xs">
                    {c.icon} {c.label}
                  </TabsTrigger>
                ))}
              </TabsList>
              {registers.map((c) => (
                <TabsContent key={c.id} value={c.id} className="mt-4">
                  <InventoryTab
                    category={c}
                    userId={userId}
                    schoolName={school}
                    directorateName={directorateName}
                    directorName={directorName}
                    committeeMember={member1}
                    committeeMember2={member2}
                  />
                </TabsContent>
              ))}
            </Tabs>
          </TabsContent>

          {user && <TabsContent value="library" className="mt-4">
            <LibraryRegister userId={user.id} schoolName={school} />
          </TabsContent>}

          <TabsContent value="inventory-exchange" forceMount className="mt-4 data-[state=inactive]:hidden">
            {user && <InventoryExchange
              key={user.id}
              userId={user.id}
              collectInventory={() => collectInventoryReport(user.id)}
              collectRegisterPages={() => collectRegisterPages(user.id)}
              collectSavedRegisters={() => collectSavedSchoolRegisters(user.id)}
            />}
          </TabsContent>

          <TabsContent value="disposal" className="mt-4">
            <DisposalSection
              userId={userId}
              schoolName={school}
              directorateName={directorateName}
              directorName={directorName}
              member1={member1}
              member2={member2}
            />
          </TabsContent>

          <TabsContent value="absence" className="mt-4">
            <TeacherAbsenceTracker userId={userId} schoolName={school} />
          </TabsContent>

          <TabsContent value="forms" className="mt-4">
            <AdminFormsSection schoolName={school} directorName={directorName} userId={userId} />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
