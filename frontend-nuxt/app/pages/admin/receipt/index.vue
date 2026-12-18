<template>
  <div class="receipt-management-page">
    <!-- TOP HEADER -->
    <div class="page-header slide-up">
      <div class="header-info">
        <h1>Tanda Terima Digital (BAST)</h1>
        <p>Kelola serah terima faktur (impor massal CSV) dan perangkat internal berbasis akun EDPSBY.</p>
      </div>

      <div class="header-actions-group">
        <v-btn
          color="success"
          variant="flat"
          class="rounded-xl elevation-1 text-none font-weight-bold"
          prepend-icon="mdi-file-excel"
          @click="downloadTemplateCSV"
        >
          Template Faktur
        </v-btn>

        <v-btn
          color="indigo-darken-2"
          variant="flat"
          class="rounded-xl elevation-1 text-none font-weight-bold"
          prepend-icon="mdi-refresh"
          :loading="loading"
          @click="fetchReceipts"
        >
          Refresh
        </v-btn>

        <v-tooltip location="top">
          <template #activator="{ props }">
            <v-btn
              v-bind="props"
              icon="mdi-file-plus-outline"
              color="indigo-darken-2"
              variant="flat"
              class="rounded-xl elevation-1"
              size="large"
              @click="openCreateDialog"
            />
          </template>
          <span>Buat Tanda Terima</span>
        </v-tooltip>
      </div>
    </div>

    <!-- FILTER BAR -->
    <v-card class="rounded-2xl border elevation-0 slide-up delay-1 mb-4 pa-4 bg-white">
      <div class="d-flex flex-wrap justify-space-between align-center" style="gap: 12px;">
        <v-btn-toggle
          v-model="scope"
          mandatory
          density="compact"
          color="indigo-darken-2"
          @update:model-value="fetchReceipts"
        >
          <v-btn value="inbox" class="text-none font-weight-bold">Inbox Saya</v-btn>
          <v-btn value="sent" class="text-none font-weight-bold">Saya Kirim</v-btn>
        </v-btn-toggle>

        <div class="d-flex flex-wrap align-center" style="gap: 10px;">
          <v-select
            v-model="filters.receipt_type"
            :items="receiptTypeFilterOptions"
            item-title="title"
            item-value="value"
            label="Tipe"
            variant="outlined"
            density="compact"
            hide-details
            style="width: 170px;"
            @update:model-value="fetchReceipts"
          />
          <v-select
            v-model="filters.status"
            :items="['ALL', 'DRAFT', 'PENDING_SIGN', 'PARTIAL', 'COMPLETED', 'VOID']"
            label="Status"
            variant="outlined"
            density="compact"
            hide-details
            style="width: 165px;"
            @update:model-value="fetchReceipts"
          />
        </div>
      </div>
    </v-card>

    <!-- MAIN CARD TABLE CONTAINER -->
    <v-card class="rounded-2xl border elevation-0 slide-up delay-1">
      <v-data-table
        :headers="headers"
        :items="filteredReceipts"
        :search="searchQuery"
        :loading="loading"
        :items-per-page="10"
        :items-per-page-options="[5, 10, 25, 50]"
        class="custom-table"
        no-data-text="Belum ada data tanda terima"
        @click:row="(_, row: any) => openDetailDialog(row.item.id)"
      >
        <template #top>
          <div class="px-4 pt-4 pb-2 d-flex justify-space-between align-center flex-wrap" style="gap: 12px;">
            <v-text-field
              v-model="searchQuery"
              prepend-inner-icon="mdi-magnify"
              label="Cari nomor dokumen, cabang, atau catatan..."
              variant="outlined"
              density="compact"
              hide-details
              clearable
              style="max-width: 360px;"
              class="rounded-lg"
            />
            <div class="text-caption font-weight-bold text-slate-600">
              Total: <strong>{{ filteredReceipts.length }}</strong> Dokumen
            </div>
          </div>
        </template>

        <template #item.receipt_number="{ item }">
          <div>
            <span class="d-block font-weight-bold text-slate-900">{{ item.receipt_number }}</span>
            <span class="text-caption text-slate-500">{{ item.nama_spoint_snapshot || item.kode_spoint || '-' }}</span>
          </div>
        </template>

        <template #item.receipt_type="{ item }">
          <v-chip size="small" variant="tonal" color="indigo-darken-2" class="font-weight-bold">
            {{ receiptTypeLabel(item.receipt_type) }}
          </v-chip>
        </template>

        <template #item.total_amount="{ item }">
          <span class="font-weight-semibold text-slate-800">{{ formatRupiah(item.total_amount) }}</span>
        </template>

        <template #item.status="{ item }">
          <v-chip size="small" :color="statusColor(item.status)" variant="flat" class="font-weight-bold">
            {{ item.status }}
          </v-chip>
        </template>

        <template #item.created_at="{ item }">
          <span class="text-slate-500 text-caption">{{ formatDate(item.created_at || item.createdAt) }}</span>
        </template>

        <template #item.actions="{ item }">
          <div class="d-flex align-center justify-end" style="gap: 4px;" @click.stop>
            <v-btn
              icon="mdi-eye-outline"
              size="small"
              variant="text"
              color="indigo-darken-2"
              title="Buka Detail"
              @click="openDetailDialog(item.id)"
            />
            <v-btn
              v-if="item.status === 'DRAFT'"
              icon="mdi-send-outline"
              size="small"
              variant="text"
              color="primary"
              title="Kirim ke Inbox Penerima"
              @click="sendToInbox(item.id)"
            />
            <v-btn
              v-if="item.status !== 'VOID' && item.status !== 'COMPLETED'"
              icon="mdi-cancel"
              size="small"
              variant="text"
              color="error"
              title="Batalkan (VOID)"
              @click="openVoidDialog(item)"
            />
          </div>
        </template>
      </v-data-table>
    </v-card>

    <!-- DIALOG BUAT TANDA TERIMA -->
    <v-dialog v-model="createDialog.show" max-width="540" persistent>
      <v-card class="rounded-2xl pa-5 elevation-4">
        <div class="d-flex justify-space-between align-center mb-4">
          <h3 class="text-subtitle-1 font-weight-bold text-slate-900">Buat Tanda Terima Baru</h3>
          <v-btn icon="mdi-close" variant="text" size="small" @click="createDialog.show = false" />
        </div>

        <v-form @submit.prevent="submitCreate">
          <div class="mb-3">
            <label class="d-block text-caption font-weight-bold text-slate-700 mb-1">Tipe Dokumen</label>
            <v-select
              v-model="form.receipt_type"
              :items="receiptTypeOptions"
              item-title="title"
              item-value="value"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />
            <div class="text-caption text-slate-500 mt-1">
              {{ receiptTypeDescription(form.receipt_type) }}
            </div>
          </div>

          <div class="mb-3">
            <label class="d-block text-caption font-weight-bold text-slate-700 mb-1">Akun Penerima (Wajib EDPSBY)</label>
            <v-autocomplete
              v-model="form.receiver_user_id"
              :items="users"
              item-title="label"
              item-value="id"
              placeholder="Pilih akun user penerima..."
              variant="outlined"
              density="comfortable"
              :rules="[(v: any) => !!v || 'Akun penerima wajib dipilih']"
              hide-details="auto"
            />
          </div>

          <v-row dense class="mb-3">
            <v-col cols="12" sm="4">
              <label class="d-block text-caption font-weight-bold text-slate-700 mb-1">Kode SP</label>
              <v-text-field v-model="form.kode_spoint" variant="outlined" density="comfortable" hide-details />
            </v-col>
            <v-col cols="12" sm="8">
              <label class="d-block text-caption font-weight-bold text-slate-700 mb-1">Nama Cabang / Stock Point</label>
              <v-text-field v-model="form.nama_spoint_snapshot" variant="outlined" density="comfortable" hide-details />
            </v-col>
          </v-row>

          <div v-if="form.receipt_type === 'LOAN'" class="mb-3">
            <label class="d-block text-caption font-weight-bold text-slate-700 mb-1">Batas Kembali (Peminjaman)</label>
            <v-text-field v-model="form.due_return_date" type="date" variant="outlined" density="comfortable" hide-details />
          </div>

          <div class="mb-3">
            <label class="d-block text-caption font-weight-bold text-slate-700 mb-1">Catatan</label>
            <v-textarea v-model="form.note" rows="2" variant="outlined" density="comfortable" hide-details />
          </div>

          <div class="d-flex justify-end mt-5" style="gap: 8px;">
            <v-btn variant="text" class="text-none font-weight-bold rounded-xl px-4" @click="createDialog.show = false">
              Batal
            </v-btn>
            <v-btn
              color="indigo-darken-2"
              type="submit"
              class="text-none font-weight-bold rounded-xl px-6 elevation-0"
              :loading="createDialog.saving"
            >
              Simpan Draft
            </v-btn>
          </div>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- DIALOG DETAIL, BULK IMPORT CSV, INPUT ITEM & SIGNATURE -->
    <v-dialog v-model="detailDialog.show" max-width="1120" scrollable>
      <v-card v-if="activeReceipt" class="rounded-2xl elevation-4 detail-modal-card">
        <!-- HEADER STICKY -->
        <div class="detail-header-sticky pa-5 pb-3 border-b bg-white">
          <div class="d-flex flex-wrap justify-space-between align-start" style="gap: 12px;">
            <div>
              <div class="text-caption font-weight-bold text-indigo-darken-2">{{ activeReceipt.receipt_number }}</div>
              <h3 class="text-h6 font-weight-bold text-slate-900">
                {{ receiptTypeLabel(activeReceipt.receipt_type) }}
                <v-chip size="small" :color="statusColor(activeReceipt.status)" class="ml-2 font-weight-bold">
                  {{ activeReceipt.status }}
                </v-chip>
                <v-chip v-if="outcomeBadge" size="small" variant="tonal" :color="outcomeBadge.color" class="ml-1 font-weight-bold">
                  {{ outcomeBadge.label }}
                </v-chip>
              </h3>
              <div class="text-caption text-slate-600 d-flex flex-wrap align-center" style="gap: 8px;">
                <span>Jumlah: <strong>{{ printRowCount }}</strong></span>
                <span>|</span>
                <span>Total: <strong>{{ formatRupiah(activeReceipt.total_amount) }}</strong></span>
                <template v-if="printRowCount > 0 && activeReceipt.status !== 'DRAFT'">
                  <span>|</span>
                  <span>
                    Belum Dicek: <strong class="text-amber-darken-2">{{ lineSummary.pending }}</strong> ·
                    Diterima: <strong class="text-success">{{ lineSummary.accepted }}</strong> ·
                    Ditolak: <strong class="text-error">{{ lineSummary.rejected }}</strong> ·
                    Dikembalikan: <strong class="text-warning">{{ lineSummary.returned }}</strong>
                  </span>
                </template>
                <span v-if="activeReceipt.due_return_date">
                  | Batas Kembali: <strong>{{ activeReceipt.due_return_date.slice(0, 10) }}</strong>
                </span>
              </div>
            </div>

            <div class="d-flex flex-wrap align-center" style="gap: 8px;">
              <v-btn
                v-if="activeReceipt.status === 'DRAFT'"
                color="indigo-darken-2"
                size="small"
                prepend-icon="mdi-send"
                class="text-none font-weight-bold rounded-xl"
                @click="sendToInbox(activeReceipt.id)"
              >
                Kirim ke Inbox
              </v-btn>
              <v-btn
                variant="outlined"
                size="small"
                prepend-icon="mdi-printer"
                class="text-none font-weight-bold rounded-xl"
                @click="printDoc"
              >
                Cetak
              </v-btn>
              <v-btn icon="mdi-close" variant="text" size="small" @click="detailDialog.show = false" />
            </div>
          </div>
        </div>

        <!-- BODY SCROLLABLE -->
        <div class="detail-body-scroll pa-5">
          <!-- BULK IMPORT CSV FAKTUR (SAAT DRAFT & INVOICE) -->
          <v-card
            v-if="activeReceipt.receipt_type === 'INVOICE' && activeReceipt.status === 'DRAFT'"
            variant="outlined"
            class="rounded-xl pa-4 mb-4 bg-slate-50"
          >
            <div class="text-subtitle-2 font-weight-bold text-slate-900 mb-2">
              Impor Massal Faktur (CSV / Tempel dari Excel)
            </div>
            <v-file-input
              v-model="bulkInvoice.file"
              accept=".csv"
              label="Pilih File CSV Faktur"
              variant="outlined"
              density="compact"
              hide-details
              class="mb-3 bg-white"
              @update:model-value="handleCSVFile"
            />
            <div class="d-flex justify-space-between align-center mt-3">
              <span class="text-caption text-slate-700">
                Pratinjau: <strong>{{ bulkInvoice.rows.length }}</strong> faktur |
                Total: <strong>{{ formatRupiah(previewInvoiceTotal) }}</strong>
              </span>
              <v-btn
                color="success"
                class="text-none font-weight-bold rounded-xl"
                :disabled="!bulkInvoice.rows.length"
                :loading="bulkInvoice.loading"
                @click="submitBulkInvoices"
              >
                Impor {{ bulkInvoice.rows.length }} Faktur
              </v-btn>
            </div>
          </v-card>

          <!-- INPUT ITEM MANUAL (SAAT DRAFT & BUKAN FAKTUR) -->
          <v-card
            v-if="activeReceipt.receipt_type !== 'INVOICE' && activeReceipt.status === 'DRAFT'"
            variant="outlined"
            class="rounded-xl pa-4 mb-4 bg-slate-50"
          >
            <div class="text-subtitle-2 font-weight-bold text-slate-900 mb-3">
              Tambah Barang / Perangkat ({{ receiptTypeLabel(activeReceipt.receipt_type) }})
            </div>
            <v-row dense>
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model="itemDraft.item_name"
                  label="Nama Barang / Perangkat *"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="12" sm="3">
                <v-text-field
                  v-model="itemDraft.brand_model"
                  label="Merk / Tipe"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="12" sm="3">
                <v-text-field
                  v-model="itemDraft.serial_number"
                  label="Nomor Seri"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="6" sm="2">
                <v-text-field
                  v-model.number="itemDraft.qty"
                  type="number"
                  min="1"
                  label="Jumlah"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="6" sm="2" class="mt-2">
                <v-text-field
                  v-model="itemDraft.unit"
                  label="Satuan"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="6" sm="2" class="mt-2">
                <v-select
                  v-model="itemDraft.item_condition"
                  :items="conditionOptions"
                  item-title="title"
                  item-value="value"
                  label="Kondisi"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="12" sm="3" class="mt-2">
                <v-text-field
                  v-model="itemDraft.asset_tag"
                  label="Kode Aset"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
              <v-col cols="12" sm="5" class="mt-2">
                <v-text-field
                  v-model="itemDraft.note"
                  label="Kelengkapan / Catatan"
                  variant="outlined"
                  density="compact"
                  class="bg-white"
                  hide-details
                />
              </v-col>
            </v-row>

            <div class="d-flex justify-end mt-3" style="gap: 8px;">
              <v-btn
                variant="outlined"
                class="text-none font-weight-bold rounded-xl"
                :disabled="!itemDraft.item_name.trim()"
                @click="queueItemDraft"
              >
                Tambah ke Antrean
              </v-btn>
              <v-btn
                color="indigo-darken-2"
                class="text-none font-weight-bold rounded-xl"
                :disabled="!pendingItems.length"
                :loading="itemSaving"
                @click="submitItems"
              >
                Simpan {{ pendingItems.length }} Item
              </v-btn>
            </div>

            <v-table v-if="pendingItems.length" density="compact" class="border rounded-lg mt-3 bg-white">
              <thead>
                <tr>
                  <th>Barang</th>
                  <th>Merk/SN</th>
                  <th class="text-right">Jumlah</th>
                  <th>Kondisi</th>
                  <th class="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(it, idx) in pendingItems" :key="idx">
                  <td>{{ it.item_name }}</td>
                  <td>{{ [it.brand_model, it.serial_number].filter(Boolean).join(' / ') || '-' }}</td>
                  <td class="text-right">{{ it.qty }} {{ it.unit }}</td>
                  <td>{{ conditionLabel(it.item_condition) }}</td>
                  <td class="text-right">
                    <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" @click="pendingItems.splice(idx, 1)" />
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-card>

          <!-- SEARCH BAR DI DALAM DETAIL TANDA TERIMA -->
          <div class="d-flex flex-wrap justify-space-between align-center mb-3" style="gap: 10px;">
            <v-text-field
              v-model="detailSearch"
              prepend-inner-icon="mdi-magnify"
              :label="activeReceipt.receipt_type === 'INVOICE'
                ? 'Cari No. Invoice...'
                : 'Cari Nama Barang, Merk, SN, Aset, Catatan...'"
              variant="outlined"
              density="compact"
              hide-details
              clearable
              style="max-width: 440px;"
              class="bg-white rounded-lg"
            />
            <div class="text-caption text-slate-600">
              Menampilkan <strong>{{ visibleDetailCount }}</strong> dari <strong>{{ printRowCount }}</strong> baris
            </div>
          </div>

          <!-- TABEL DETAIL FAKTUR (SCROLL SENDIRI + STICKY HEADER) -->
          <div v-if="activeReceipt.receipt_type === 'INVOICE'" class="detail-table-scroll border rounded-xl mb-4">
            <v-table density="compact" fixed-header>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tanggal</th>
                  <th>Customer</th>
                  <th>No. Invoice</th>
                  <th>Jatuh Tempo</th>
                  <th>No. BPB</th>
                  <th>Faktur Pajak</th>
                  <th class="text-right">Nominal</th>
                  <th>Catatan</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="inv in filteredDetailInvoices"
                  :key="inv.id"
                  :class="{ 'detail-row-match': hasDetailFilter }"
                >
                  <td>{{ inv.line_no }}</td>
                  <td>{{ inv.tanggal?.slice(0, 10) }}</td>
                  <td>{{ inv.cust_cd }} - {{ inv.cust_nm }}</td>
                  <td class="font-weight-medium">{{ inv.no_invoice }}</td>
                  <td>{{ inv.due_date?.slice(0, 10) || '-' }}</td>
                  <td>{{ inv.no_bpb || '-' }}</td>
                  <td>{{ inv.no_faktur_pajak || '-' }}</td>
                  <td class="text-right">{{ formatRupiah(inv.nominal) }}</td>
                  <td>
                    <v-text-field
                      v-if="canConfirm"
                      v-model="inv.note"
                      density="compact"
                      variant="underlined"
                      hide-details
                      placeholder="Catatan..."
                    />
                    <span v-else>{{ inv.note || '-' }}</span>
                  </td>
                  <td>
                    <v-select
                      v-if="canConfirm"
                      v-model="inv.status"
                      :items="lineStatusOptions"
                      item-title="title"
                      item-value="value"
                      density="compact"
                      variant="underlined"
                      hide-details
                      style="width: 145px;"
                    />
                    <v-chip v-else size="x-small" :color="statusColor(inv.status)">{{ lineStatusLabel(inv.status) }}</v-chip>
                  </td>
                </tr>
                <tr v-if="!filteredDetailInvoices.length">
                  <td colspan="10" class="text-center text-slate-500 py-4">
                    {{ hasDetailFilter ? 'Tidak ada no. invoice yang cocok dengan pencarian.' : 'Belum ada faktur pada dokumen ini.' }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </div>

          <!-- TABEL DETAIL BARANG / PERANGKAT -->
          <div v-else class="detail-table-scroll border rounded-xl mb-4">
            <v-table density="compact" fixed-header>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Nama Barang</th>
                  <th>Merk / Tipe</th>
                  <th>Seri / Aset</th>
                  <th class="text-right">Jumlah</th>
                  <th>Kondisi</th>
                  <th>Catatan</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="it in filteredDetailItems"
                  :key="it.id"
                  :class="{ 'detail-row-match': hasDetailFilter }"
                >
                  <td>{{ it.line_no }}</td>
                  <td class="font-weight-medium">{{ it.item_name }}</td>
                  <td>{{ it.brand_model || '-' }}</td>
                  <td>{{ [it.serial_number, it.asset_tag].filter(Boolean).join(' / ') || '-' }}</td>
                  <td class="text-right">{{ it.qty }} {{ it.unit || 'UNIT' }}</td>
                  <td>{{ conditionLabel(it.item_condition) }}</td>
                  <td>
                    <v-text-field
                      v-if="canConfirm"
                      v-model="it.note"
                      density="compact"
                      variant="underlined"
                      hide-details
                      placeholder="Catatan..."
                    />
                    <span v-else>{{ it.note || '-' }}</span>
                  </td>
                  <td>
                    <v-select
                      v-if="canConfirm"
                      v-model="it.status"
                      :items="lineStatusOptions"
                      item-title="title"
                      item-value="value"
                      density="compact"
                      variant="underlined"
                      hide-details
                      style="width: 145px;"
                    />
                    <v-chip v-else size="x-small" :color="statusColor(it.status)">{{ lineStatusLabel(it.status) }}</v-chip>
                  </td>
                </tr>
                <tr v-if="!filteredDetailItems.length">
                  <td colspan="8" class="text-center text-slate-500 py-4">
                    {{ hasDetailFilter ? 'Tidak ada item yang cocok dengan pencarian.' : 'Belum ada item pada dokumen ini.' }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </div>

          <!-- BUKTI TTD (JIKA SUDAH DITANDATANGANI) -->
          <div v-if="activeReceipt.signature_receiver_path" class="mt-2 d-flex justify-space-between align-end">
            <div class="text-caption text-slate-600">
              <div>Kode Verifikasi: <strong>{{ activeReceipt.verification_code }}</strong></div>
              <div>Waktu Selesai: {{ formatDate(activeReceipt.signed_at) }}</div>
            </div>
            <div class="text-center">
              <img
                :src="resolveAssetUrl(activeReceipt.signature_receiver_path)"
                alt="TTD Penerima"
                style="height: 68px; border-bottom: 1px solid #334155;"
              />
              <div class="text-caption text-slate-700">Penerima</div>
            </div>
          </div>
        </div>

        <!-- FOOTER STICKY KONFIRMASI & TTD -->
        <div v-if="canConfirm" class="detail-sign-sticky px-5 py-3 border-t bg-slate-50">
          <div class="d-flex flex-wrap justify-space-between align-center mb-2" style="gap: 8px;">
            <span class="text-caption font-weight-bold text-slate-900">
              Pengecekan, Simpan Progres (PARTIAL) & Tanda Tangan Penerima
            </span>
            <div class="d-flex" style="gap: 6px;">
              <v-btn size="x-small" variant="tonal" color="success" @click="acceptAllLines">
                Terima Semua
              </v-btn>
              <v-btn size="x-small" variant="tonal" color="error" @click="rejectAllLines">
                Tolak Semua
              </v-btn>
            </div>
          </div>

          <div class="d-flex flex-wrap align-center" style="gap: 12px;">
            <canvas
              ref="sigCanvas"
              width="300"
              height="96"
              class="sig-canvas bg-white"
              @pointerdown="startDraw"
              @pointermove="draw"
              @pointerup="stopDraw"
              @pointerleave="stopDraw"
            />
            <v-text-field
              v-model="confirmDialog.note"
              label="Catatan Penerimaan"
              variant="outlined"
              density="compact"
              class="bg-white flex-grow-1"
              style="min-width: 220px;"
              hide-details
            />
            <div class="d-flex flex-column" style="gap: 6px;">
              <v-btn size="small" variant="outlined" class="rounded-lg text-none" @click="clearCanvas">
                Hapus TTD
              </v-btn>
              <v-btn
                size="small"
                variant="tonal"
                color="orange-darken-2"
                class="rounded-lg text-none font-weight-bold"
                :disabled="allLinesDecided"
                :loading="confirmDialog.savingProgress"
                @click="saveProgress"
              >
                Simpan Progres
              </v-btn>
              <v-btn
                size="small"
                :color="confirmButtonColor"
                class="rounded-lg text-none font-weight-bold"
                :disabled="hasPendingLines"
                :loading="confirmDialog.loading"
                @click="submitConfirm"
              >
                {{ confirmButtonLabel }}
              </v-btn>
            </div>
          </div>

          <div v-if="hasPendingLines" class="text-caption text-orange-darken-2 mt-2">
            Masih ada <strong>{{ lineSummary.pending }}</strong> baris berstatus <strong>Belum Dicek</strong>. Gunakan <strong>Simpan Progres</strong> untuk menyimpan sebagai <strong>PARTIAL</strong>, atau selesaikan semua baris sebelum TTD final.
          </div>
        </div>

        <div
          v-else-if="['PENDING_SIGN', 'PARTIAL'].includes(activeReceipt.status)"
          class="px-5 py-3 border-t bg-white"
        >
          <v-alert type="info" variant="tonal" density="compact" class="mb-0">
            Dokumen menunggu tanda tangan akun penerima (<strong>{{ activeReceipt.receiver_name || activeReceipt.receiver_user_id }}</strong>).
          </v-alert>
        </div>
      </v-card>
    </v-dialog>

    <!-- DIALOG VOID -->
    <v-dialog v-model="voidDialog.show" max-width="400" persistent>
      <v-card class="rounded-2xl pa-5 elevation-4">
        <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-2">Batalkan Tanda Terima (VOID)</h3>
        <p class="text-caption text-slate-600 mb-3">
          Dokumen <strong>{{ voidDialog.item?.receipt_number }}</strong> akan dibatalkan.
        </p>
        <v-textarea
          v-model="voidDialog.reason"
          label="Alasan Pembatalan *"
          rows="2"
          variant="outlined"
          density="compact"
          hide-details
          class="mb-4"
        />
        <div class="d-flex justify-end" style="gap: 8px;">
          <v-btn variant="text" class="text-none rounded-xl" @click="voidDialog.show = false">Batal</v-btn>
          <v-btn color="error" class="text-none font-weight-bold rounded-xl" :loading="voidDialog.loading" @click="executeVoid">
            Ya, Batalkan
          </v-btn>
        </div>
      </v-card>
    </v-dialog>

    <!-- GLOBAL TOAST NOTIFICATION -->
    <v-snackbar
      v-model="toast.show"
      :color="toast.color"
      location="top right"
      timeout="3500"
      elevation="4"
      rounded="pill"
    >
      <div class="d-flex align-center" style="gap: 8px;">
        <v-icon :icon="toast.icon" size="20" />
        <span class="font-weight-semibold text-body-2">{{ toast.message }}</span>
      </div>
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useNuxtApp, useRuntimeConfig } from '#imports'

definePageMeta({
  layout: 'admin',
  middleware: ['auth-menu']
})

const { $api } = useNuxtApp()
const config = useRuntimeConfig()
const apiBaseRaw = String((config.public as any)?.apiBase || 'http://localhost:8090')
const apiOrigin = apiBaseRaw.replace(/\/api\/?$/, '')

const resolveAssetUrl = (assetPath?: string | null) => {
  if (!assetPath) return ''
  if (/^(https?:\/\/|data:|blob:)/i.test(assetPath)) return assetPath
  const normalized = assetPath.startsWith('/') ? assetPath : `/${assetPath}`
  return `${apiOrigin}${normalized}`
}

const receiptTypeOptions = [
  { title: 'Faktur', value: 'INVOICE' },
  { title: 'Serah Terima', value: 'HANDOVER' }
]

const receiptTypeFilterOptions = [
  { title: 'Semua Tipe', value: 'ALL' },
  ...receiptTypeOptions
]

const receiptTypeLabel = (type?: string | null) => {
  if (!type) return '-'
  const map: Record<string, string> = {
    INVOICE: 'Faktur',
    HANDOVER: 'Serah Terima',
    LOAN: 'Peminjaman',
    RETURN: 'Pengembalian',
    SERVICE: 'Servis'
  }
  return map[String(type).toUpperCase()] || type
}

const receiptTypeDescription = (type?: string | null) => {
  const map: Record<string, string> = {
    INVOICE: 'Penyerahan dokumen tagihan/faktur (mendukung impor CSV massal).',
    HANDOVER: 'Penyerahan tetap, mutasi, atau pengalihan tanggung jawab perangkat.'
  }
  return (type && map[type]) || ''
}

const lineStatusOptions = [
  { title: 'Belum Dicek', value: 'PENDING' },
  { title: 'Diterima', value: 'ACCEPTED' },
  { title: 'Ditolak', value: 'REJECTED' },
  { title: 'Dikembalikan', value: 'RETURNED' }
]

const lineStatusLabel = (status?: string | null) => {
  if (!status) return '-'
  const map: Record<string, string> = {
    PENDING: 'Belum Dicek',
    ACCEPTED: 'Diterima',
    REJECTED: 'Ditolak',
    RETURNED: 'Dikembalikan'
  }
  return map[String(status).toUpperCase()] || status
}

const conditionOptions = [
  { title: 'Baik', value: 'GOOD' },
  { title: 'Rusak', value: 'DAMAGED' },
  { title: 'Perlu Cek', value: 'NEED_CHECK' }
]

const conditionLabel = (val?: string | null) => {
  if (!val) return '-'
  const map: Record<string, string> = {
    GOOD: 'Baik',
    DAMAGED: 'Rusak',
    NEED_CHECK: 'Perlu Cek'
  }
  return map[String(val).toUpperCase()] || val
}

const receipts = ref<any[]>([])
const users = ref<any[]>([])
const currentUser = ref<{ id: string | null; username: string | null; email: string | null }>({
  id: null,
  username: null,
  email: null
})
const loading = ref(true)
const searchQuery = ref('')
const scope = ref<'inbox' | 'sent'>('inbox')
const filters = reactive({ receipt_type: 'ALL', status: 'ALL' })

const toast = reactive({
  show: false,
  message: '',
  color: 'indigo-darken-2',
  icon: 'mdi-check-circle-outline'
})

const showToast = (message: string, type: 'success' | 'error' = 'success') => {
  toast.message = message
  toast.color = type === 'success' ? 'indigo-darken-2' : 'error'
  toast.icon = type === 'success' ? 'mdi-check-circle-outline' : 'mdi-alert-circle-outline'
  toast.show = true
}

const headers = [
  { title: 'No. Dokumen', key: 'receipt_number' },
  { title: 'Tipe', key: 'receipt_type', width: '140px' },
  { title: 'Total Nominal', key: 'total_amount', width: '160px' },
  { title: 'Status', key: 'status', width: '140px' },
  { title: 'Dibuat', key: 'created_at', width: '130px' },
  { title: 'Aksi', key: 'actions', align: 'end' as const, sortable: false, width: '130px' }
]

const createDialog = reactive({ show: false, saving: false })
const form = reactive({
  receipt_type: 'INVOICE',
  receiver_user_id: null as any,
  kode_spoint: '',
  nama_spoint_snapshot: '',
  due_return_date: '',
  note: ''
})

const detailDialog = reactive({ show: false })
const activeReceipt = ref<any>(null)
const detailInvoices = ref<any[]>([])
const detailItems = ref<any[]>([])
const detailSearch = ref('')

const hasDetailFilter = computed(() => Boolean((detailSearch.value || '').trim()))

// HANYA COCOKKAN NO. INVOICE SAAT DOKUMEN INVOICE DIKLIK
const isInvoiceMatch = (inv: any) => {
  const q = (detailSearch.value || '').trim().toLowerCase()
  if (!q) return true
  return String(inv?.no_invoice ?? '').toLowerCase().includes(q)
}

const isItemMatch = (it: any) => {
  const q = (detailSearch.value || '').trim().toLowerCase()
  if (!q) return true
  return [
    it.line_no,
    it.item_name,
    it.brand_model,
    it.serial_number,
    it.asset_tag,
    it.qty,
    it.unit,
    it.item_condition,
    it.note,
    it.status
  ]
    .filter((v) => v !== null && v !== undefined)
    .some((v) => String(v).toLowerCase().includes(q))
}

const filteredDetailInvoices = computed(() =>
  detailInvoices.value.filter(isInvoiceMatch)
)

const filteredDetailItems = computed(() =>
  detailItems.value.filter(isItemMatch)
)

const visibleDetailCount = computed(() =>
  activeReceipt.value?.receipt_type === 'INVOICE'
    ? filteredDetailInvoices.value.length
    : filteredDetailItems.value.length
)

const printRowCount = computed(() => {
  if (!activeReceipt.value) return 0
  return activeReceipt.value.receipt_type === 'INVOICE'
    ? detailInvoices.value.length
    : detailItems.value.length
})

const lineSummary = computed(() => {
  const rows = activeReceipt.value?.receipt_type === 'INVOICE' ? detailInvoices.value : detailItems.value
  return rows.reduce(
    (acc, r) => {
      if (r.status === 'PENDING') acc.pending++
      else if (r.status === 'ACCEPTED') acc.accepted++
      else if (r.status === 'REJECTED') acc.rejected++
      else if (r.status === 'RETURNED') acc.returned++
      return acc
    },
    { pending: 0, accepted: 0, rejected: 0, returned: 0 }
  )
})

const hasPendingLines = computed(() => lineSummary.value.pending > 0)

const outcomeBadge = computed(() => {
  if (!activeReceipt.value || activeReceipt.value.status !== 'COMPLETED') return null
  const total = printRowCount.value
  if (!total) return null
  const { accepted, rejected, returned } = lineSummary.value
  if (rejected === total) return { label: 'Semua Ditolak', color: 'error' }
  if (returned === total) return { label: 'Semua Dikembalikan', color: 'warning' }
  if (rejected > 0 || returned > 0) return { label: 'Sebagian Retur/Ditolak', color: 'orange-darken-2' }
  return null
})

const confirmButtonLabel = computed(() => {
  const total = printRowCount.value
  const { accepted, rejected, returned } = lineSummary.value
  if (total > 0 && rejected === total) return 'Tolak & TTD'
  if (total > 0 && returned === total) return 'Kembalikan & TTD'
  if (accepted > 0 && (rejected > 0 || returned > 0)) return 'Konfirmasi Sebagian & TTD'
  return 'Setujui & TTD'
})

const confirmButtonColor = computed(() => {
  const total = printRowCount.value
  const { rejected, returned } = lineSummary.value
  if (total > 0 && rejected === total) return 'error'
  if (total > 0 && returned === total) return 'warning'
  return 'indigo-darken-2'
})

const itemDraft = reactive({
  item_name: '',
  brand_model: '',
  serial_number: '',
  asset_tag: '',
  qty: 1,
  unit: 'UNIT',
  item_condition: 'GOOD',
  note: ''
})
const pendingItems = ref<any[]>([])
const itemSaving = ref(false)

const bulkInvoice = reactive({
  file: null as any,
  rows: [] as any[],
  loading: false
})

const confirmDialog = reactive({ note: '', loading: false, savingProgress: false })
const voidDialog = reactive({ show: false, item: null as any, reason: '', loading: false })

const sigCanvas = ref<HTMLCanvasElement | null>(null)
let drawing = false

const isReceiverMatch = (receipt: any) => {
  if (!receipt) return false
  const rId = receipt.receiver_user_id != null ? String(receipt.receiver_user_id) : ''
  if (currentUser.value.id && rId && rId === currentUser.value.id) return true
  const rUser = String(receipt.receiver_username || '').toLowerCase()
  if (currentUser.value.username && rUser && rUser === currentUser.value.username) return true
  const rEmail = String(receipt.receiver_email || '').toLowerCase()
  if (currentUser.value.email && rEmail && rEmail === currentUser.value.email) return true
  return false
}

const canConfirm = computed(() => {
  if (!activeReceipt.value) return false
  return (
    isReceiverMatch(activeReceipt.value) &&
    ['PENDING_SIGN', 'PARTIAL'].includes(activeReceipt.value.status)
  )
})

const filteredReceipts = computed(() => {
  if (!searchQuery.value) return receipts.value
  const q = searchQuery.value.toLowerCase()
  return receipts.value.filter((item) =>
    item.receipt_number?.toLowerCase().includes(q) ||
    item.nama_spoint_snapshot?.toLowerCase().includes(q) ||
    item.kode_spoint?.toLowerCase().includes(q) ||
    item.note?.toLowerCase().includes(q)
  )
})

const previewInvoiceTotal = computed(() =>
  bulkInvoice.rows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0)
)

const extractError = (err: any, fallback: string) =>
  err?.data?.message || err?.data?.error || err?.message || fallback

const formatRupiah = (val: any) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(val || 0))

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return '-'
  return new Date(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

const statusColor = (status: string) => {
  const map: Record<string, string> = {
    DRAFT: 'grey',
    PENDING_SIGN: 'amber-darken-2',
    PARTIAL: 'orange-darken-2',
    COMPLETED: 'success',
    VOID: 'error',
    PENDING: 'amber-darken-2',
    ACCEPTED: 'success',
    REJECTED: 'error',
    RETURNED: 'warning'
  }
  return map[status] || 'grey'
}

const fetchMeAndUsers = async () => {
  try {
    const rawUserData = localStorage.getItem('user_data')
    if (rawUserData) {
      const parsed = JSON.parse(rawUserData)
      const u = parsed?.user || parsed
      const uid = u?.id ?? u?.user_id ?? u?.userId ?? null
      currentUser.value = {
        id: uid !== null && uid !== undefined ? String(uid) : null,
        username: u?.username ? String(u.username).toLowerCase() : null,
        email: u?.email ? String(u.email).toLowerCase() : null
      }
    }

    const usersRes: any = await $api('/users/approvers', { method: 'GET' }).catch(() => null)
    const rawUsers = usersRes?.data || (Array.isArray(usersRes) ? usersRes : [])
    users.value = rawUsers.map((u: any) => ({
      id: u.id,
      label: `${u.name || u.username} (${u.email || ''})`
    }))
  } catch (err) {
    console.error('Gagal memuat user:', err)
  }
}

const fetchReceipts = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      scope: scope.value,
      receipt_type: filters.receipt_type,
      status: filters.status
    })
    const endpoint = scope.value === 'inbox' ? `/receipts/inbox?${params}` : `/receipts?${params}`
    const res: any = await $api(endpoint, { method: 'GET' })
    if (res && res.success) {
      receipts.value = res.data || []
    } else if (Array.isArray(res)) {
      receipts.value = res
    } else {
      receipts.value = res?.data || []
    }
  } catch (err: any) {
    console.error('Gagal memuat tanda terima:', err)
    showToast(extractError(err, 'Gagal memuat daftar tanda terima'), 'error')
  } finally {
    loading.value = false
  }
}

const openCreateDialog = () => {
  form.receipt_type = 'INVOICE'
  form.receiver_user_id = null
  form.kode_spoint = ''
  form.nama_spoint_snapshot = ''
  form.due_return_date = ''
  form.note = ''
  createDialog.show = true
}

const allLinesDecided = computed(() => printRowCount.value > 0 && !hasPendingLines.value)

const submitCreate = async () => {
  if (!form.receiver_user_id) return showToast('Akun penerima wajib dipilih', 'error')
  createDialog.saving = true
  try {
    const res: any = await $api('/receipts', { method: 'POST', body: { ...form } })
    createDialog.show = false
    showToast('Draft tanda terima berhasil dibuat!')
    await fetchReceipts()
    const createdId = res?.data?.id || res?.id
    if (createdId) await openDetailDialog(createdId)
  } catch (err: any) {
    console.error('Gagal membuat draft:', err)
    showToast(extractError(err, 'Gagal membuat draft tanda terima'), 'error')
  } finally {
    createDialog.saving = false
  }
}

const openDetailDialog = async (id: string) => {
  try {
    const res: any = await $api(`/receipts/${id}`, { method: 'GET' })
    const payload = res?.data || res
    activeReceipt.value = payload.receipt || payload
    detailInvoices.value = (payload.invoices || []).map((inv: any) => ({ ...inv }))
    detailItems.value = (payload.items || []).map((it: any) => ({ ...it }))
    detailSearch.value = ''
    pendingItems.value = []
    bulkInvoice.file = null
    bulkInvoice.pasteText = ''
    bulkInvoice.rows = []
    confirmDialog.note = ''
    detailDialog.show = true
    await nextTick()
    clearCanvas()
  } catch (err: any) {
    console.error('Gagal memuat detail:', err)
    showToast(extractError(err, 'Gagal memuat detail tanda terima'), 'error')
  }
}

const queueItemDraft = () => {
  if (!itemDraft.item_name.trim()) return
  pendingItems.value.push({
    item_name: itemDraft.item_name.trim(),
    brand_model: itemDraft.brand_model.trim() || null,
    serial_number: itemDraft.serial_number.trim() || null,
    asset_tag: itemDraft.asset_tag.trim() || null,
    qty: Number(itemDraft.qty || 1),
    unit: itemDraft.unit.trim() || 'UNIT',
    item_condition: itemDraft.item_condition || 'GOOD',
    note: itemDraft.note.trim() || null
  })
  itemDraft.item_name = ''
  itemDraft.brand_model = ''
  itemDraft.serial_number = ''
  itemDraft.asset_tag = ''
  itemDraft.qty = 1
  itemDraft.item_condition = 'GOOD'
  itemDraft.note = ''
}

const submitItems = async () => {
  if (!activeReceipt.value || !pendingItems.value.length) return
  itemSaving.value = true
  try {
    await $api(`/receipts/${activeReceipt.value.id}/items`, {
      method: 'POST',
      body: { items: pendingItems.value }
    })
    showToast(`Berhasil menyimpan ${pendingItems.value.length} item!`)
    await openDetailDialog(activeReceipt.value.id)
    await fetchReceipts()
  } catch (err: any) {
    showToast(extractError(err, 'Gagal menyimpan item'), 'error')
  } finally {
    itemSaving.value = false
  }
}

const sendToInbox = async (id: string) => {
  try {
    await $api(`/receipts/${id}/send`, { method: 'POST' })
    showToast('Tanda terima dikirim ke inbox penerima!')
    await fetchReceipts()
    if (activeReceipt.value?.id === id) await openDetailDialog(id)
  } catch (err: any) {
    showToast(extractError(err, 'Gagal mengirim ke inbox'), 'error')
  }
}

const downloadTemplateCSV = () => {
  const csv = [
    'tanggal,cust_cd,cust_nm,no_invoice,invoice_date,due_date,no_bpb,no_faktur_pajak,nominal,note',
    '2026-12-18,C001,Toko Maju,INV-2026-0001,2026-12-18,2027-01-17,BPB-01,010.001-26.00000001,1500000,Cek fisik'
  ].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'template_tanda_terima_faktur.csv'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const parseCSVText = (text: string) => {
  const lines = text.split(/\r\n|\n/).filter((l) => l.trim() !== '')
  if (!lines.length) return []
  const firstCols = (lines[0] ?? '').split(',').map((c) => c.trim().toLowerCase())
  const hasHeader = firstCols.includes('no_invoice') || firstCols.includes('cust_cd')
  const startIdx = hasHeader ? 1 : 0

  const rows: any[] = []
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const cols = line.includes('\t') ? line.split('\t') : line.split(',')
    if (cols.length < 4) continue
    rows.push({
      tanggal: cols[0]?.trim(),
      cust_cd: cols[1]?.trim(),
      cust_nm: cols[2]?.trim(),
      no_invoice: cols[3]?.trim(),
      invoice_date: cols[4]?.trim() || null,
      due_date: cols[5]?.trim() || null,
      no_bpb: cols[6]?.trim() || null,
      no_faktur_pajak: cols[7]?.trim() || null,
      nominal: Number(String(cols[8] || 0).replace(/[^\d.-]/g, '')) || 0,
      note: cols[9]?.trim() || null
    })
  }
  return rows
}

const parseInvoiceText = () => {
  bulkInvoice.rows = parseCSVText(bulkInvoice.pasteText)
}

const handleCSVFile = (fileInput: any) => {
  const file = Array.isArray(fileInput) ? fileInput[0] : fileInput
  if (!file) {
    bulkInvoice.rows = []
    return
  }
  const reader = new FileReader()
  reader.onload = (e) => {
    const text = String(e.target?.result || '')
    bulkInvoice.rows = parseCSVText(text)
  }
  reader.readAsText(file)
}

const submitBulkInvoices = async () => {
  if (!activeReceipt.value || !bulkInvoice.rows.length) return
  bulkInvoice.loading = true
  try {
    await $api(`/receipts/${activeReceipt.value.id}/invoices/bulk`, {
      method: 'POST',
      body: { rows: bulkInvoice.rows }
    })
    showToast(`Berhasil mengimpor ${bulkInvoice.rows.length} faktur!`)
    await openDetailDialog(activeReceipt.value.id)
    await fetchReceipts()
  } catch (err: any) {
    showToast(extractError(err, 'Gagal impor faktur'), 'error')
  } finally {
    bulkInvoice.loading = false
  }
}

const acceptAllLines = () => {
  const target = activeReceipt.value?.receipt_type === 'INVOICE' ? detailInvoices.value : detailItems.value
  target.forEach((row) => { row.status = 'ACCEPTED' })
}

const rejectAllLines = () => {
  const target = activeReceipt.value?.receipt_type === 'INVOICE' ? detailInvoices.value : detailItems.value
  target.forEach((row) => { row.status = 'REJECTED' })
}

const getCanvasPos = (e: PointerEvent) => {
  const canvas = sigCanvas.value!
  const rect = canvas.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}
const startDraw = (e: PointerEvent) => {
  if (!sigCanvas.value) return
  drawing = true
  const ctx = sigCanvas.value.getContext('2d')!
  const { x, y } = getCanvasPos(e)
  ctx.beginPath()
  ctx.moveTo(x, y)
}
const draw = (e: PointerEvent) => {
  if (!drawing || !sigCanvas.value) return
  const ctx = sigCanvas.value.getContext('2d')!
  const { x, y } = getCanvasPos(e)
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#0f172a'
  ctx.lineTo(x, y)
  ctx.stroke()
}
const stopDraw = () => { drawing = false }
const clearCanvas = () => {
  if (!sigCanvas.value) return
  const ctx = sigCanvas.value.getContext('2d')!
  ctx.clearRect(0, 0, sigCanvas.value.width, sigCanvas.value.height)
}

const isCanvasBlank = (canvas: HTMLCanvasElement | null) => {
  if (!canvas) return true
  const ctx = canvas.getContext('2d')!
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return false
  }
  return true
}

const buildDecisionsPayload = () => {
  const sourceRows = activeReceipt.value?.receipt_type === 'INVOICE' ? detailInvoices.value : detailItems.value
  return sourceRows.map((row) => ({
    id: row.id,
    status: row.status,
    note: row.note || null
  }))
}

const saveProgress = async () => {
  if (!activeReceipt.value) return
  if (allLinesDecided.value) {
    return showToast('Semua baris sudah diputuskan. Silakan tanda tangan dan klik tombol konfirmasi final.', 'error')
  }
  confirmDialog.savingProgress = true
  try {
    const signatureBase64 = isCanvasBlank(sigCanvas.value)
      ? null
      : sigCanvas.value?.toDataURL('image/png') || null
    await $api(`/receipts/${activeReceipt.value.id}/confirm`, {
      method: 'POST',
      body: {
        note: confirmDialog.note || null,
        signature_base64: signatureBase64,
        decisions: buildDecisionsPayload()
      }
    })
    showToast('Progres pengecekan disimpan (PARTIAL).')
    await openDetailDialog(activeReceipt.value.id)
    await fetchReceipts()
  } catch (err: any) {
    showToast(extractError(err, 'Gagal menyimpan progres'), 'error')
  } finally {
    confirmDialog.savingProgress = false
  }
}

const submitConfirm = async () => {
  if (!activeReceipt.value) return
  if (hasPendingLines.value) {
    return showToast('Selesaikan semua baris (jangan biarkan Belum Dicek) sebelum TTD final', 'error')
  }
  if (isCanvasBlank(sigCanvas.value)) {
    return showToast('Tanda tangan penerima wajib diisi sebelum mengirim konfirmasi', 'error')
  }
  confirmDialog.loading = true
  try {
    const signatureBase64 = sigCanvas.value?.toDataURL('image/png') || null
    await $api(`/receipts/${activeReceipt.value.id}/confirm`, {
      method: 'POST',
      body: {
        note: confirmDialog.note,
        signature_base64: signatureBase64,
        decisions: buildDecisionsPayload()
      }
    })
    showToast('Tanda terima berhasil dikonfirmasi!')
    await openDetailDialog(activeReceipt.value.id)
    await fetchReceipts()
  } catch (err: any) {
    showToast(extractError(err, 'Gagal konfirmasi tanda terima'), 'error')
  } finally {
    confirmDialog.loading = false
  }
}

const openVoidDialog = (item: any) => {
  voidDialog.item = item
  voidDialog.reason = ''
  voidDialog.show = true
}

const executeVoid = async () => {
  if (!voidDialog.item || !voidDialog.reason.trim()) {
    return showToast('Alasan pembatalan wajib diisi', 'error')
  }
  voidDialog.loading = true
  try {
    await $api(`/receipts/${voidDialog.item.id}/void`, {
      method: 'POST',
      body: { void_reason: voidDialog.reason.trim() }
    })
    voidDialog.show = false
    showToast('Tanda terima berhasil dibatalkan!')
    await fetchReceipts()
  } catch (err: any) {
    showToast(extractError(err, 'Gagal membatalkan dokumen'), 'error')
  } finally {
    voidDialog.loading = false
  }
}

const escapeHtml = (v: any) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const toDataUrlSafe = async (url: string) => {
  if (!url) return ''
  if (url.startsWith('data:')) return url
  try {
    const resp = await fetch(url, { credentials: 'include' })
    if (!resp.ok) return url
    const blob = await resp.blob()
    return await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(String(reader.result || url))
      reader.onerror = () => resolve(url)
      reader.readAsDataURL(blob)
    })
  } catch {
    return url
  }
}

const printDoc = async () => {
  const r = activeReceipt.value
  if (!r) return

  const isInvoice = r.receipt_type === 'INVOICE'
  const rawSigUrl = r.signature_receiver_path ? resolveAssetUrl(r.signature_receiver_path) : ''
  const sigUrl = rawSigUrl ? await toDataUrlSafe(rawSigUrl) : ''
  const printedAt = formatDate(new Date().toISOString())
  const typeLabel = receiptTypeLabel(r.receipt_type)
  const rowsForPrint = isInvoice ? filteredDetailInvoices.value : filteredDetailItems.value

  const tableHtml = isInvoice
    ? `
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Tanggal</th>
            <th>Customer</th>
            <th>No. Invoice</th>
            <th>Jatuh Tempo</th>
            <th>No. BPB</th>
            <th>Faktur Pajak</th>
            <th class="num">Nominal</th>
            <th>Catatan</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsForPrint
            .map(
              (inv, i) => `
            <tr>
              <td>${inv.line_no ?? i + 1}</td>
              <td>${escapeHtml(inv.tanggal?.slice(0, 10) || '-')}</td>
              <td>${escapeHtml(`${inv.cust_cd || ''} - ${inv.cust_nm || ''}`)}</td>
              <td>${escapeHtml(inv.no_invoice || '-')}</td>
              <td>${escapeHtml(inv.due_date?.slice(0, 10) || '-')}</td>
              <td>${escapeHtml(inv.no_bpb || '-')}</td>
              <td>${escapeHtml(inv.no_faktur_pajak || '-')}</td>
              <td class="num">${escapeHtml(formatRupiah(inv.nominal))}</td>
              <td>${escapeHtml(inv.note || '-')}</td>
              <td>${escapeHtml(lineStatusLabel(inv.status))}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
    : `
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Nama Barang</th>
            <th>Merk / Tipe</th>
            <th>Seri / Aset</th>
            <th class="num">Jumlah</th>
            <th>Kondisi</th>
            <th>Catatan</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsForPrint
            .map(
              (it, i) => `
            <tr>
              <td>${it.line_no ?? i + 1}</td>
              <td>${escapeHtml(it.item_name || '-')}</td>
              <td>${escapeHtml(it.brand_model || '-')}</td>
              <td>${escapeHtml([it.serial_number, it.asset_tag].filter(Boolean).join(' / ') || '-')}</td>
              <td class="num">${escapeHtml(`${it.qty ?? 0} ${it.unit || 'UNIT'}`)}</td>
              <td>${escapeHtml(conditionLabel(it.item_condition))}</td>
              <td>${escapeHtml(it.note || '-')}</td>
              <td>${escapeHtml(lineStatusLabel(it.status))}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(r.receipt_number || 'BAST')}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, system-ui, -apple-system, sans-serif;
      color: #0f172a;
      font-size: 9pt;
    }
    .header {
      display: table;
      width: 100%;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 6px;
      margin-bottom: 8px;
    }
    .header-left { display: table-cell; vertical-align: top; }
    .header-right { display: table-cell; vertical-align: top; text-align: right; font-size: 8.5pt; line-height: 1.4; }
    .doc-no { font-size: 8.5pt; font-weight: 700; color: #334155; }
    h2 { margin: 2px 0; font-size: 12pt; font-weight: 800; }
    .meta { font-size: 8.5pt; line-height: 1.4; }
    .parties {
      display: table;
      width: 100%;
      font-size: 8.5pt;
      margin-bottom: 6px;
    }
    .parties > div { display: table-cell; }
    .parties > div:nth-child(2) { text-align: center; }
    .parties > div:nth-child(3) { text-align: right; }
    .note {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      padding: 5px 8px;
      margin-bottom: 8px;
      font-size: 8.5pt;
    }
    table { width: 100%; border-collapse: collapse; font-size: 8pt; margin-bottom: 12px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td {
      border: 1px solid #94a3b8;
      padding: 3px 5px;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
    }
    th { background: #f1f5f9; font-weight: 700; }
    td.num, th.num { text-align: right; }
    .footer-wrap {
      break-inside: avoid;
      page-break-inside: avoid;
      margin-top: 10px;
    }
    .footer-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #ffffff;
    }
    .footer-table td {
      border: none;
      vertical-align: top;
      padding: 10px 12px;
    }
    .verify-cell {
      width: 38%;
      font-size: 8.5pt;
      line-height: 1.6;
      border-right: 1px solid #e2e8f0 !important;
    }
    .sign-cell {
      width: 31%;
      text-align: center;
      font-size: 8.5pt;
      border-right: 1px solid #e2e8f0 !important;
    }
    .sign-cell:last-child { border-right: none !important; }
    .sign-title { font-weight: 700; color: #334155; margin-bottom: 4px; }
    .sig-img { height: 56px; max-width: 190px; object-fit: contain; display: block; margin: 4px auto; }
    .sig-space { height: 56px; }
    .sig-name {
      border-top: 1px solid #0f172a;
      padding-top: 4px;
      margin-top: 4px;
      font-weight: 700;
      display: inline-block;
      min-width: 170px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <div class="doc-no">${escapeHtml(r.receipt_number)}</div>
      <h2>BERITA ACARA SERAH TERIMA (${escapeHtml(typeLabel)})</h2>
      <div class="meta">
        Cabang / Stock Point: <strong>${escapeHtml(r.nama_spoint_snapshot || r.kode_spoint || '-')}</strong>
        | Status: <strong>${escapeHtml(r.status)}</strong>
      </div>
    </div>
    <div class="header-right">
      <div>Jumlah Baris: <strong>${rowsForPrint.length}</strong></div>
      <div>Total Nominal: <strong>${escapeHtml(formatRupiah(r.total_amount))}</strong></div>
      ${r.due_return_date ? `<div>Batas Kembali: <strong>${escapeHtml(r.due_return_date.slice(0, 10))}</strong></div>` : ''}
    </div>
  </div>

  <div class="parties">
    <div>Pengirim: <strong>${escapeHtml(r.sender_name || r.sender_user_id || '-')}</strong></div>
    <div>Penerima: <strong>${escapeHtml(r.receiver_name || r.receiver_user_id || '-')}</strong></div>
    <div>Tanggal Cetak: <strong>${escapeHtml(printedAt)}</strong></div>
  </div>

  ${r.note ? `<div class="note">Catatan Dokumen: ${escapeHtml(r.note)}</div>` : ''}

  ${tableHtml}

  <div class="footer-wrap">
    <table class="footer-table">
      <tbody>
        <tr>
          <td class="verify-cell">
            <div class="sign-title">Informasi Verifikasi</div>
            <div>Kode Verifikasi: <strong>${escapeHtml(r.verification_code || '-')}</strong></div>
            <div>Waktu TTD: <strong>${escapeHtml(formatDate(r.signed_at))}</strong></div>
            ${r.confirm_note ? `<div>Catatan Terima: <strong>${escapeHtml(r.confirm_note)}</strong></div>` : ''}
          </td>
          <td class="sign-cell">
            <div class="sign-title">Pengirim</div>
            <div class="sig-space"></div>
            <div class="sig-name">${escapeHtml(r.sender_name || r.sender_user_id || '________________')}</div>
          </td>
          <td class="sign-cell">
            <div class="sign-title">Penerima</div>
            ${sigUrl ? `<img class="sig-img" src="${escapeHtml(sigUrl)}" alt="TTD Penerima" />` : '<div class="sig-space"></div>'}
            <div class="sig-name">${escapeHtml(r.receiver_name || r.receiver_user_id || '________________')}</div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</body>
</html>`

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.opacity = '0'
  iframe.setAttribute('aria-hidden', 'true')
  document.body.appendChild(iframe)

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
    }, 500)
  }

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  const win = iframe.contentWindow
  if (!doc || !win) {
    cleanup()
    showToast('Gagal menyiapkan area cetak.', 'error')
    return
  }

  doc.open()
  doc.write(html)
  doc.close()

  const triggerPrint = () => {
    win.onafterprint = cleanup
    win.focus()
    win.print()
    setTimeout(cleanup, 15000)
  }

  const img = doc.querySelector('img')
  if (img && !img.complete) {
    img.addEventListener('load', triggerPrint, { once: true })
    img.addEventListener('error', triggerPrint, { once: true })
  } else {
    setTimeout(triggerPrint, 180)
  }
}

onMounted(async () => {
  await fetchMeAndUsers()
  await fetchReceipts()
})
</script>

<style scoped>
.receipt-management-page {
  max-width: 1140px;
  margin: 0 auto;
  padding: 10px 0 40px 0;
  font-family: 'Inter', system-ui, -apple-system, sans-serif;
  color: #1e293b;
  box-sizing: border-box;
}

.receipt-management-page .page-header {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 20px 26px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 10px -2px rgba(0, 0, 0, 0.02);
}

.receipt-management-page .header-actions-group {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.receipt-management-page .header-info h1 {
  font-size: 19px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 2px 0;
  letter-spacing: -0.3px;
}

.receipt-management-page .header-info p {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}

.receipt-management-page :deep(.v-data-table) {
  background: transparent !important;
}

.receipt-management-page :deep(.v-data-table-header th) {
  font-weight: 700 !important;
  color: #475569 !important;
  background-color: #f8fafc !important;
  text-transform: uppercase;
  font-size: 11px !important;
  letter-spacing: 0.5px;
  border-bottom: 1px solid #e2e8f0 !important;
}

.receipt-management-page :deep(.v-data-table td) {
  border-bottom: 1px solid #f1f5f9 !important;
  padding-top: 10px !important;
  padding-bottom: 10px !important;
}

.detail-row-match td {
  background-color: #eef2ff !important;
}

.detail-modal-card {
  display: flex;
  flex-direction: column;
  max-height: 92vh;
  overflow: hidden;
}

.detail-header-sticky {
  flex-shrink: 0;
  z-index: 3;
}

.detail-body-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  min-height: 0;
}

.detail-table-scroll {
  max-height: 46vh;
  overflow: auto;
  background: #ffffff;
}

.detail-sign-sticky {
  flex-shrink: 0;
  z-index: 3;
}

.sig-canvas {
  border: 1.5px dashed #94a3b8;
  border-radius: 10px;
  touch-action: none;
  flex-shrink: 0;
}

.slide-up {
  opacity: 0;
  transform: translateY(10px);
  animation: slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.delay-1 {
  animation-delay: 0.05s;
}

@keyframes slideUp {
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 800px) {
  .receipt-management-page .page-header {
    flex-direction: column;
    align-items: flex-start;
    padding: 20px;
  }
  .receipt-management-page .header-actions-group {
    width: 100%;
    flex-wrap: wrap;
    justify-content: flex-start;
  }
}
</style>