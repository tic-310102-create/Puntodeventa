import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  Edit3,
  FolderCog,
  Plus,
  Search,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../../stores/toastStore';
import type { ApiEnvelope, Category, Product, ProductPriceTier, Unit } from '../../types';
import { formatCurrency, formatQuantity } from '../../utils/format';

interface ProductFormState {
  id?: number;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  category_id: string;
  unit_id: string;
  cost_price: string;
  sale_price: string;
  wholesale_price: string;
  wholesale_min_qty: string;
  tax_rate: string;
  tax_included: boolean;
  track_stock: boolean;
  is_active: boolean;
  initial_stock: string;
  min_stock: string;
  location: string;
  price_tiers: ProductPriceTier[];
}

const CATEGORY_COLORS = [
  '#4f46e5',
  '#059669',
  '#dc2626',
  '#d97706',
  '#2563eb',
  '#9333ea',
  '#0891b2',
  '#475569',
];

const emptyForm = (defaultUnitId = '', preselectedCatId = ''): ProductFormState => ({
  sku: '',
  barcode: '',
  name: '',
  description: '',
  category_id: preselectedCatId,
  unit_id: defaultUnitId,
  cost_price: '0',
  sale_price: '',
  wholesale_price: '',
  wholesale_min_qty: '',
  tax_rate: '16',
  tax_included: true,
  track_stock: true,
  is_active: true,
  initial_stock: '0',
  min_stock: '5',
  location: '',
  price_tiers: [],
});

export function ProductsPage() {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  // Estado del Administrador de Categorías (Crear / Editar / Eliminar)
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catColor, setCatColor] = useState(CATEGORY_COLORS[0]);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<number | null>(null);

  const [form, setForm] = useState<ProductFormState>(emptyForm());
  const [saving, setSaving] = useState(false);

  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission('catalog.manage');

  const { data: metaData } = useQuery({
    queryKey: ['products-meta'],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<{ categories: Category[]; units: Unit[] }>>('/products/meta');
      return res.data.data;
    },
  });

  const { data: productsRes, isLoading } = useQuery({
    queryKey: ['catalog-products', search, categoryId, lowStockOnly],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<Product[]>>('/products', {
        params: {
          search: search || undefined,
          category_id: categoryId || undefined,
          low_stock: lowStockOnly || undefined,
          status: 'all',
          per_page: 100,
        },
      });
      return res.data;
    },
  });

  const categories = metaData?.categories ?? [];
  const units = metaData?.units ?? [];
  const products = productsRes?.data ?? [];

  const resetCategoryForm = () => {
    setEditingCat(null);
    setCatName('');
    setCatDesc('');
    setCatColor(CATEGORY_COLORS[0]);
    setConfirmDeleteCatId(null);
  };

  const openCategoryManager = (catToEdit?: Category) => {
    if (catToEdit) {
      setEditingCat(catToEdit);
      setCatName(catToEdit.name);
      setCatDesc(catToEdit.description ?? '');
      setCatColor(catToEdit.color || CATEGORY_COLORS[0]);
    } else {
      resetCategoryForm();
    }
    setCatModalOpen(true);
  };

  const openCreate = () => {
    setForm(emptyForm(units[0] ? String(units[0].id) : '', categoryId));
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      sku: p.sku,
      barcode: p.barcode ?? '',
      name: p.name,
      description: p.description ?? '',
      category_id: p.category_id ? String(p.category_id) : '',
      unit_id: String(p.unit_id),
      cost_price: String(p.cost_price),
      sale_price: String(p.sale_price),
      wholesale_price: p.wholesale_price !== null ? String(p.wholesale_price) : '',
      wholesale_min_qty: p.wholesale_min_qty !== null ? String(p.wholesale_min_qty) : '',
      tax_rate: String(p.tax_rate),
      tax_included: p.tax_included,
      track_stock: p.track_stock,
      is_active: p.is_active,
      initial_stock: '0',
      min_stock: String(p.min_stock),
      location: p.location ?? '',
      price_tiers: p.price_tiers ? [...p.price_tiers] : [],
    });
    setModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        sku: form.sku.trim(),
        barcode: form.barcode.trim() || null,
        name: form.name.trim(),
        description: form.description.trim() || null,
        category_id: form.category_id ? Number(form.category_id) : null,
        unit_id: Number(form.unit_id),
        cost_price: Number(form.cost_price || 0),
        sale_price: Number(form.sale_price),
        wholesale_price: form.wholesale_price ? Number(form.wholesale_price) : null,
        wholesale_min_qty: form.wholesale_min_qty ? Number(form.wholesale_min_qty) : null,
        tax_rate: Number(form.tax_rate || 0),
        tax_included: form.tax_included,
        track_stock: form.track_stock,
        is_active: form.is_active,
        initial_stock: form.id ? undefined : Number(form.initial_stock || 0),
        min_stock: Number(form.min_stock || 0),
        location: form.location.trim() || null,
        price_tiers: form.price_tiers.filter(
          (t) => t.name.trim() && Number(t.min_quantity) > 0 && Number(t.unit_price) > 0
        ),
      };

      if (form.id) {
        await apiClient.put(`/products/${form.id}`, payload);
        pushToast('Producto actualizado correctamente.', 'success');
      } else {
        await apiClient.post('/products', payload);
        pushToast('Producto creado y registrado en inventario.', 'success');
      }
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['products-meta'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: catName.trim(),
        description: catDesc.trim() || null,
        color: catColor,
      };
      if (editingCat) {
        await apiClient.put(`/categories/${editingCat.id}`, payload);
        pushToast('Categoría actualizada correctamente.', 'success');
      } else {
        await apiClient.post('/categories', payload);
        pushToast('Categoría creada exitosamente.', 'success');
      }
      resetCategoryForm();
      queryClient.invalidateQueries({ queryKey: ['products-meta'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    setSaving(true);
    try {
      await apiClient.delete(`/categories/${cat.id}`);
      if (categoryId === String(cat.id)) {
        setCategoryId('');
      }
      if (editingCat?.id === cat.id) {
        resetCategoryForm();
      }
      setConfirmDeleteCatId(null);
      pushToast(`Categoría "${cat.name}" eliminada.`, 'success');
      queryClient.invalidateQueries({ queryKey: ['products-meta'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
    } catch (err) {
      pushToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeSelectedCategory = categories.find((c) => String(c.id) === categoryId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Catálogo de Productos y Categorías
          </h1>
          <p className="text-sm text-slate-500">
            Administra departamentos, SKU, códigos de barras, costos, precios de mayoreo y stock mínimo
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => openCategoryManager()}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm flex items-center gap-2 shadow-2xs cursor-pointer"
            >
              <FolderCog className="w-4 h-4 text-indigo-600" />
              Categorías ({categories.length})
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Nuevo Producto
            </button>
          </div>
        )}
      </div>

      {/* Cinta visual de Categorías con acceso directo a Editar / Eliminar */}
      {categories.length > 0 && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 px-2">
              <Tags className="w-3.5 h-3.5" /> Categorías:
            </span>
            <button
              type="button"
              onClick={() => setCategoryId('')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                categoryId === ''
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Todas
            </button>
            {categories.map((c) => {
              const selected = categoryId === String(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(selected ? '' : String(c.id))}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    selected
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/10"
                    style={{ backgroundColor: c.color || '#4f46e5' }}
                  />
                  <span>{c.name}</span>
                  <span className={`text-[10px] ${selected ? 'text-indigo-200' : 'text-slate-400'}`}>
                    ({c.products_count ?? 0})
                  </span>
                </button>
              );
            })}
          </div>

          {canManage && activeSelectedCategory && (
            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
              <button
                type="button"
                onClick={() => openCategoryManager(activeSelectedCategory)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Editar "{activeSelectedCategory.name}"
              </button>
              <button
                type="button"
                onClick={() => {
                  openCategoryManager();
                  setConfirmDeleteCatId(activeSelectedCategory.id);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-xs font-bold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Barra de Búsqueda y Filtros */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código de barras, SKU o descripción..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
        >
          <option value="">Todas las categorías</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setLowStockOnly(!lowStockOnly)}
          className={`px-3.5 py-2.5 rounded-xl border text-sm font-bold flex items-center gap-2 cursor-pointer ${
            lowStockOnly
              ? 'bg-amber-100 border-amber-400 text-amber-900'
              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          Bajo Stock
        </button>
      </div>

      {/* Tabla de Productos */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
              <tr>
                <th className="px-4 py-3">SKU / Código</th>
                <th className="px-4 py-3">Producto</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3 text-right">Costo</th>
                <th className="px-4 py-3 text-right">Menudeo</th>
                <th className="px-4 py-3 text-right">Mayoreo</th>
                <th className="px-4 py-3 text-right">Existencia</th>
                <th className="px-4 py-3">Estado</th>
                {canManage && <th className="px-4 py-3 text-right">Editar</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    Cargando productos...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-14 text-center">
                    <div className="max-w-md mx-auto space-y-3">
                      <p className="text-base font-extrabold text-slate-900">
                        {search || categoryId || lowStockOnly
                          ? 'Sin productos para estos filtros'
                          : 'Aún no has registrado productos en tu catálogo'}
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {search || categoryId || lowStockOnly
                          ? 'Prueba cambiando los criterios de búsqueda o limpiando los filtros activos.'
                          : 'Comienza organizando tus categorías y dando de alta tus productos con código de barras, costo, precio de venta y stock inicial.'}
                      </p>
                      {canManage && !search && !categoryId && !lowStockOnly && (
                        <div className="pt-2 flex items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openCategoryManager()}
                            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                          >
                            1. Gestionar Categorías
                          </button>
                          <button
                            type="button"
                            onClick={openCreate}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-xs cursor-pointer"
                          >
                            2. Agregar Primer Producto
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-xs text-slate-800">{p.sku}</div>
                      <div className="font-mono text-[11px] text-slate-400">{p.barcode ?? 'Sin código'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        IVA {p.tax_rate}% • {p.location ? `Ubicación: ${p.location}` : 'Sin ubicación'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                      {p.category ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: p.category.color || '#4f46e5' }}
                          />
                          {p.category.name}
                        </span>
                      ) : (
                        <span className="text-slate-400">Sin categoría</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                      {formatCurrency(p.cost_price)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-indigo-700 tabular-nums">
                      {formatCurrency(p.sale_price)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-emerald-700 font-semibold tabular-nums">
                      {p.wholesale_price
                        ? `${formatCurrency(p.wholesale_price)} (${p.wholesale_min_qty}+)`
                        : p.price_tiers && p.price_tiers.length > 0
                        ? `${formatCurrency(p.price_tiers[0].unit_price)} (${p.price_tiers[0].min_quantity}+)`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                          p.stock <= 0
                            ? 'bg-rose-100 text-rose-800'
                            : p.is_low_stock
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {formatQuantity(p.stock, p.unit?.allows_decimals)} {p.unit?.code}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">Mín: {p.min_stock}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold ${
                          p.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {p.is_active ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Administrador Completo de Categorías (Crear, Editar y Eliminar) */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FolderCog className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="font-bold text-lg">Gestión de Categorías</h3>
                  <p className="text-xs text-slate-400">Crea, edita o elimina los departamentos de tu catálogo</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCatModalOpen(false);
                  resetCategoryForm();
                }}
              >
                <X className="w-5 h-5 text-slate-400 hover:text-white cursor-pointer" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
              {/* Formulario Crear / Editar */}
              <form
                onSubmit={handleSaveCategory}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                    {editingCat ? `Editando: ${editingCat.name}` : 'Nueva Categoría'}
                  </span>
                  {editingCat && (
                    <button
                      type="button"
                      onClick={resetCategoryForm}
                      className="text-xs font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Cancelar edición
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Nombre *</label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="Ej. Bebidas, Abarrotes, Ferretería"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Descripción</label>
                    <input
                      type="text"
                      value={catDesc}
                      onChange={(e) => setCatDesc(e.target.value)}
                      placeholder="Opcional"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-600">Color distintivo:</span>
                    <div className="flex items-center gap-1.5">
                      {CATEGORY_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setCatColor(hex)}
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                            catColor === hex ? 'scale-115 ring-2 ring-offset-2 ring-slate-900' : 'opacity-80 hover:opacity-100'
                          }`}
                        >
                          {catColor === hex && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    {saving ? 'Guardando...' : editingCat ? 'Actualizar Categoría' : '+ Crear Categoría'}
                  </button>
                </div>
              </form>

              {/* Listado de Categorías Existentes */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Categorías Registradas ({categories.length})
                </h4>

                {categories.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6 text-center border border-dashed border-slate-200 rounded-xl">
                    Todavía no hay categorías creadas. Usa el formulario superior para agregar la primera.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {categories.map((cat) => {
                      const isConfirming = confirmDeleteCatId === cat.id;
                      return (
                        <div
                          key={cat.id}
                          className="p-3.5 bg-white hover:bg-slate-50/80 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color || '#4f46e5' }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-slate-900 truncate">{cat.name}</span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                  {cat.products_count ?? 0} prod.
                                </span>
                              </div>
                              {cat.description && (
                                <p className="text-xs text-slate-500 truncate mt-0.5">{cat.description}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isConfirming ? (
                              <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                                <span className="text-xs font-bold text-rose-800">¿Eliminar?</span>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleDeleteCategory(cat)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                                >
                                  Sí
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCatId(null)}
                                  className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCat(cat);
                                    setCatName(cat.name);
                                    setCatDesc(cat.description ?? '');
                                    setCatColor(cat.color || CATEGORY_COLORS[0]);
                                    setConfirmDeleteCatId(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 text-slate-700 hover:text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCatId(cat.id)}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Borrar
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setCatModalOpen(false);
                  resetCategoryForm();
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alta / Edición de Producto */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden my-auto"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-lg">{form.id ? `Editar Producto (${form.sku})` : 'Nuevo Producto'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-white cursor-pointer" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">SKU Interno *</label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="Ej. ABA-010"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Código de Barras (EAN / UPC)
                  </label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="Escanea o escribe ej. 7501055300075"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Nombre del Producto *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Descripción comercial clara para ticket y caja"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Unidad de Medida *</label>
                  <select
                    required
                    value={form.unit_id}
                    onChange={(e) => setForm({ ...form, unit_id: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.code}) {u.allows_decimals ? '• Granel' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Categoría</label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Sin categoría</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Precio Compra ($) *</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={form.cost_price}
                    onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Precio Venta ($) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.sale_price}
                    onChange={(e) => setForm({ ...form, sale_price: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border-2 border-indigo-400 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Precio Mayoreo ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.wholesale_price}
                    onChange={(e) => setForm({ ...form, wholesale_price: e.target.value })}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Cant. Mín. Mayoreo</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.wholesale_min_qty}
                    onChange={(e) => setForm({ ...form, wholesale_min_qty: e.target.value })}
                    placeholder="Ej. 6"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Tasa IVA (%)</label>
                  <select
                    value={form.tax_rate}
                    onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="16">16% (General MX)</option>
                    <option value="8">8% (Frontera)</option>
                    <option value="0">0% (Alimentos / Medicinas)</option>
                  </select>
                </div>
                <div className="flex flex-col justify-center gap-2 pt-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.tax_included}
                      onChange={(e) => setForm({ ...form, tax_included: e.target.checked })}
                    />
                    Precio incluye IVA
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.is_active}
                      onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    />
                    Producto Activo
                  </label>
                </div>
              </div>

              {/* Escalas adicionales de mayoreo */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-600">
                    Listas / Escalas Adicionales por Volumen (Opcional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        price_tiers: [...form.price_tiers, { name: 'Caja', min_quantity: 12, unit_price: 0 }],
                      })
                    }
                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    + Agregar escala
                  </button>
                </div>
                {form.price_tiers.map((tier, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Nombre (ej. Medio Mayoreo)"
                      value={tier.name}
                      onChange={(e) => {
                        const copy = [...form.price_tiers];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setForm({ ...form, price_tiers: copy });
                      }}
                      className="col-span-5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <input
                      type="number"
                      step="0.001"
                      placeholder="Cant. Mín"
                      value={tier.min_quantity}
                      onChange={(e) => {
                        const copy = [...form.price_tiers];
                        copy[idx] = { ...copy[idx], min_quantity: Number(e.target.value) };
                        setForm({ ...form, price_tiers: copy });
                      }}
                      className="col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Precio Unit."
                      value={tier.unit_price || ''}
                      onChange={(e) => {
                        const copy = [...form.price_tiers];
                        copy[idx] = { ...copy[idx], unit_price: Number(e.target.value) };
                        setForm({ ...form, price_tiers: copy });
                      }}
                      className="col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          price_tiers: form.price_tiers.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-1 text-rose-500 hover:text-rose-700 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {!form.id && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Stock Inicial (Kardex)
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={form.initial_stock}
                      onChange={(e) => setForm({ ...form, initial_stock: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Stock Mínimo (Alerta)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Pasillo / Ubicación</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="Ej. Pasillo A2 / Vitrina"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer"
              >
                {saving ? 'Guardando...' : form.id ? 'Guardar Cambios' : 'Crear Producto'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
