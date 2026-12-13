import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useSecurity } from '../context/SecurityContext';
import { sanitizeCsvCell } from '../utils/clientCryptoVault';
import { FarmTransaction } from '../types';
import { MarketPriceView } from './MarketPriceView';
import {
  BadgeDollarSign,
  TrendingUp,
  TrendingDown,
  Download,
  Plus,
  Trash2,
  Calendar,
  Layers,
  Sparkles,
  Calculator,
  ArrowUpRight,
  ArrowDownRight,
  X,
  FileSpreadsheet
} from 'lucide-react';

export const FinancePriceView: React.FC = () => {
  const { transactions, addTransaction, deleteTransaction, localeTag, t } = useApp();
  const { status: secStatus, requestSecurityVerification } = useSecurity();
  const [activeTab, setActiveTab] = useState<'finance' | 'market_prices' | 'yield_calc'>('finance');
  const [showAddTxModal, setShowAddTxModal] = useState<boolean>(false);

  // New Transaction Form state
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [txCategory, setTxCategory] = useState<FarmTransaction['category']>('fertilizer');
  const [txAmount, setTxAmount] = useState<number>(500000);
  const [txCropName, setTxCropName] = useState<string>(() => t('finDefaultCropName'));
  const [txDescription, setTxDescription] = useState<string>('');

  // Season Yield Calculator state
  const [cropType, setCropType] = useState('saurieng');
  const [acreage, setAcreage] = useState<number>(5); // 5 sào / 5000 m2
  const [treesCount, setTreesCount] = useState<number>(100);

  // Financial calculations
  const totalIncome = transactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = transactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const netProfit = totalIncome - totalExpense;

  const handleAddTx = (e: React.FormEvent) => {
    e.preventDefault();
    addTransaction({
      date: new Date().toISOString().split('T')[0],
      type: txType,
      category: txCategory,
      amount: Number(txAmount),
      cropName: txCropName,
      description: txDescription || (txType === 'income' ? t('finDefaultSaleDesc') : t('finDefaultExpenseDesc'))
    });
    setShowAddTxModal(false);
    setTxDescription('');
  };

  const handleExportCSV = async () => {
    if (secStatus.totpEnabled) {
      const check = await requestSecurityVerification('export_data', t('finVerifyExportDesc'));
      if (!check.verified) return;
    }

    const headers = [t('finCsvHeaders')];
    const rows = transactions.map(tx =>
      [
        sanitizeCsvCell(tx.id),
        sanitizeCsvCell(tx.date),
        sanitizeCsvCell(tx.type === 'income' ? t('finCsvTypeIncome') : t('finCsvTypeExpense')),
        sanitizeCsvCell(tx.category),
        sanitizeCsvCell(tx.cropName),
        sanitizeCsvCell(tx.description),
        sanitizeCsvCell(tx.amount),
      ].join(',')
    );
    const summary = [
      '',
      `${sanitizeCsvCell(t('finCsvTotalIncome'))},${sanitizeCsvCell(totalIncome)}`,
      `${sanitizeCsvCell(t('finCsvTotalExpense'))},${sanitizeCsvCell(totalExpense)}`,
      `${sanitizeCsvCell(t('finCsvNetProfit'))},${sanitizeCsvCell(netProfit)}`,
    ];

    const csvContent = '\uFEFF' + [headers, ...rows, ...summary].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Bao_Cao_Tai_Chinh_Nong_Nghiep_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Yield Calculator logic
  const calculateYield = () => {
    if (cropType === 'saurieng') {
      const avgKgPerTree = 80;
      const totalKg = treesCount * avgKgPerTree;
      const expectedRevenue = totalKg * 85000;
      const estCost = treesCount * 650000;
      return { totalKg, expectedRevenue, estCost, profit: expectedRevenue - estCost, unit: 'kg' };
    } else if (cropType === 'lua') {
      const totalKg = acreage * 750; // 750kg / sào
      const expectedRevenue = totalKg * 8200;
      const estCost = acreage * 2200000;
      return { totalKg, expectedRevenue, estCost, profit: expectedRevenue - estCost, unit: 'kg' };
    } else {
      const totalKg = acreage * 1200;
      const expectedRevenue = totalKg * 25000;
      const estCost = acreage * 9000000;
      return { totalKg, expectedRevenue, estCost, profit: expectedRevenue - estCost, unit: 'kg' };
    }
  };

  const yieldData = calculateYield();

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Top Header & Sub-navigation */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <BadgeDollarSign className="w-7 h-7 text-emerald-600" />
            <span>{t('finTitle')}</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500">
            {t('finSubtitle')}
          </p>
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-2xl text-xs font-bold">
          <button
            onClick={() => setActiveTab('finance')}
            className={`px-3 py-1.5 rounded-xl cursor-pointer transition-colors ${
              activeTab === 'finance'
                ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
            }`}
          >
            {t('finTabLedger')}
          </button>
          <button
            onClick={() => setActiveTab('market_prices')}
            className={`px-3 py-1.5 rounded-xl cursor-pointer transition-colors ${
              activeTab === 'market_prices'
                ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
            }`}
          >
            {t('finTabMarketPrices')}
          </button>
          <button
            onClick={() => setActiveTab('yield_calc')}
            className={`px-3 py-1.5 rounded-xl cursor-pointer transition-colors ${
              activeTab === 'yield_calc'
                ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
            }`}
          >
            {t('finTabYieldCalc')}
          </button>
        </div>
      </div>

      {/* VIEW 1: SỔ THU CHI & BÁO CÁO TÀI CHÍNH */}
      {activeTab === 'finance' && (
        <div className="space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-1">
              <span className="text-xs text-zinc-500 font-semibold">{t('totalIncome')}</span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                +{totalIncome.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
              </div>
              <span className="text-[11px] text-zinc-400">{t('finIncomeSourceHint')}</span>
            </div>

            <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-1">
              <span className="text-xs text-zinc-500 font-semibold">{t('totalExpense')}</span>
              <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
                -{totalExpense.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
              </div>
              <span className="text-[11px] text-zinc-400">{t('finExpenseSourceHint')}</span>
            </div>

            <div className="bg-gradient-to-tr from-emerald-600 to-teal-600 p-5 rounded-2xl text-white shadow-md shadow-emerald-700/20 space-y-1">
              <span className="text-xs opacity-90 font-semibold">{t('netProfit')}</span>
              <div className="text-2xl font-black">
                {netProfit >= 0 ? '+' : ''}{netProfit.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
              </div>
              <span className="text-[11px] opacity-90">
                {t('finProfitMargin', { pct: totalIncome > 0 ? Math.round((netProfit / totalIncome) * 100) : 0 })}
              </span>
            </div>
          </div>

          {/* Action Bar: Add transaction & Export CSV */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <h3 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>{t('finMonthlyLedgerTitle')}</span>
            </h3>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={handleExportCSV}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-emerald-600" />
                <span>{t('exportReport')}</span>
              </button>

              <button
                onClick={() => setShowAddTxModal(true)}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition-colors cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addTransaction')}</span>
              </button>
            </div>
          </div>

          {/* Transaction Table */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-xs">
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {transactions.map(tx => (
                <div
                  key={tx.id}
                  className="p-3.5 sm:p-4 flex items-center justify-between hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm ${
                        tx.type === 'income'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {tx.type === 'income' ? <ArrowUpRight className="w-5 h-5" /> : <ArrowDownRight className="w-5 h-5" />}
                    </div>

                    <div>
                      <div className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100">
                        {tx.description}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {tx.cropName} • {tx.date}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div
                        className={`font-black text-sm sm:text-base ${
                          tx.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}{tx.amount.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                      </div>
                      <span className="text-[10px] text-zinc-400 capitalize">{tx.category}</span>
                    </div>

                    <button
                      onClick={() => deleteTransaction(tx.id)}
                      className="p-1.5 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                      title={t('finDeleteTxTitle')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: GIÁ NÔNG SẢN THỊ TRƯỜNG & DỰ BÁO (D3.JS) */}
      {activeTab === 'market_prices' && (
        <MarketPriceView embedded />
      )}

      {/* VIEW 3: TÍNH NĂNG SUẤT & DỰ BÁO LÃI VỤ MÙA */}
      {activeTab === 'yield_calc' && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-6">
          <div className="flex items-center gap-2">
            <Calculator className="w-6 h-6 text-emerald-600" />
            <div>
              <h3 className="font-extrabold text-base sm:text-lg text-zinc-900 dark:text-zinc-100">
                {t('finYieldTitle')}
              </h3>
              <p className="text-xs text-zinc-500">
                {t('finYieldSubtitle')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                {t('finYieldCropLabel')}
              </label>
              <select
                value={cropType}
                onChange={e => setCropType(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-bold"
              >
                <option value="saurieng">{t('finCropDurian')}</option>
                <option value="lua">{t('finCropRice')}</option>
                <option value="rausach">{t('finCropVeg')}</option>
              </select>
            </div>

            <div>
              <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                {t('finAcreageLabel')}
              </label>
              <input
                type="number"
                value={acreage}
                onChange={e => setAcreage(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-bold"
              />
            </div>

            {cropType === 'saurieng' && (
              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('finTreesCountLabel')}
                </label>
                <input
                  type="number"
                  value={treesCount}
                  onChange={e => setTreesCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-bold"
                />
              </div>
            )}
          </div>

          {/* Results Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 text-center space-y-1">
              <span className="text-xs text-zinc-500">{t('finEstOutputLabel')}</span>
              <div className="text-xl font-extrabold text-emerald-600">
                {yieldData.totalKg.toLocaleString(localeTag)} {yieldData.unit}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 text-center space-y-1">
              <span className="text-xs text-zinc-500">{t('finEstCostLabel')}</span>
              <div className="text-xl font-extrabold text-rose-500">
                {yieldData.estCost.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-center space-y-1">
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">{t('finEstProfitLabel')}</span>
              <div className="text-xl font-black text-emerald-700 dark:text-emerald-300">
                +{yieldData.profit.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD TRANSACTION MODAL */}
      {showAddTxModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                {t('finModalTitle')}
              </h3>
              <button onClick={() => setShowAddTxModal(false)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>

            <form onSubmit={handleAddTx} className="space-y-3 text-xs">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTxType('expense')}
                  className={`flex-1 py-2 rounded-xl font-bold cursor-pointer transition-colors ${
                    txType === 'expense'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {t('finTypeExpenseBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setTxType('income')}
                  className={`flex-1 py-2 rounded-xl font-bold cursor-pointer transition-colors ${
                    txType === 'income'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {t('finTypeIncomeBtn')}
                </button>
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('finAmountLabel')}
                </label>
                <input
                  type="number"
                  required
                  value={txAmount}
                  onChange={e => setTxAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-bold"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('finCategoryLabel')}
                </label>
                <select
                  value={txCategory}
                  onChange={e => setTxCategory(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200"
                >
                  <option value="fertilizer">{t('finCatFertilizer')}</option>
                  <option value="pesticide">{t('finCatPesticide')}</option>
                  <option value="seeds">{t('finCatSeeds')}</option>
                  <option value="labor">{t('finCatLabor')}</option>
                  <option value="irrigation">{t('finCatIrrigation')}</option>
                  <option value="harvest_sale">{t('finCatHarvestSale')}</option>
                  <option value="other">{t('finCatOther')}</option>
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('finCropInputLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={txCropName}
                  onChange={e => setTxCropName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('finDescLabel')}
                </label>
                <input
                  type="text"
                  placeholder={t('finDescPlaceholder')}
                  value={txDescription}
                  onChange={e => setTxDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTxModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold"
                >
                  {t('svcCancel')}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  {t('finSaveTxBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
