<template>
  <div class="rc-page" :class="{ 'is-blurred': anyDialogOpen }">
    <!-- COMPACT TOP HEADER -->
    <header class="rc-header rc-anim">
      <div class="rc-header__identity">
        <div class="rc-header__copy">
          <h1>Tanda Terima Digital</h1>
          <p>
            Faktur, Tagihan, serah terima barang &amp; perangkat internal antar
            departemen di cabang Surabaya
          </p>
        </div>
      </div>

      <div class="rc-header__controls">
        <div
          class="rc-scope-switch"
          role="tablist"
          aria-label="Filter kotak dokumen"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="scope === 'inbox'"
            class="rc-scope-btn"
            :class="{ 'is-active': scope === 'inbox' }"
            @click="switchScope('inbox')"
          >
            <v-icon icon="mdi-inbox-arrow-down-outline" size="15" />
            <span>Inbox Saya</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="scope === 'sent'"
            class="rc-scope-btn"
            :class="{ 'is-active': scope === 'sent' }"
            @click="switchScope('sent')"
          >
            <v-icon icon="mdi-send-check-outline" size="15" />
            <span>Saya Kirim</span>
          </button>
        </div>

        <div class="rc-header__actions">
          <v-btn
            variant="outlined"
            color="success"
            size="small"
            class="rc-btn-outlined text-none font-weight-bold"
            prepend-icon="mdi-file-delimited-outline"
            @click="downloadTemplateCSV"
          >
            Template CSV
          </v-btn>
          <v-btn
            variant="outlined"
            color="indigo-darken-2"
            size="small"
            class="rc-btn-outlined text-none font-weight-bold"
            prepend-icon="mdi-refresh"
            :loading="loading"
            @click="fetchReceipts"
          >
            Refresh
          </v-btn>
          <v-btn
            color="indigo-darken-2"
            variant="flat"
            size="small"
            class="rc-btn-primary text-none font-weight-bold"
            prepend-icon="mdi-plus"
            @click="openCreateDialog"
          >
            Buat Dokumen
          </v-btn>
        </div>
      </div>
    </header>

    <!-- MAIN TABLE CARD (WITH COMPACT INLINE STATS + TOOLBAR) -->
    <v-card class="rc-table-card elevation-0 rc-anim rc-delay-1">
      <div class="rc-toolbar">
        <v-text-field
          v-model="searchQuery"
          prepend-inner-icon="mdi-magnify"
          placeholder="Cari no. dokumen, stock point, pengirim, penerima, catatan..."
          variant="outlined"
          density="compact"
          hide-details
          clearable
          class="rc-search-input"
        />

        <div class="rc-toolbar__filters">
          <v-select
            v-model="filters.receipt_type"
            :items="receiptTypeFilterOptions"
            item-title="title"
            item-value="value"
            label="Tipe Dokumen"
            variant="outlined"
            density="compact"
            hide-details
            class="rc-filter-select"
          />
          <v-select
            v-model="filters.status"
            :items="statusFilterOptions"
            item-title="title"
            item-value="value"
            label="Status"
            variant="outlined"
            density="compact"
            hide-details
            class="rc-filter-select"
          />
          <v-btn
            v-if="hasActiveTableFilter"
            variant="tonal"
            color="indigo-darken-2"
            size="small"
            class="rc-reset-btn text-none font-weight-bold"
            prepend-icon="mdi-filter-remove-outline"
            @click="resetTableFilters"
          >
            Reset
          </v-btn>
        </div>
      </div>

      <!-- COMPACT INLINE STATS BAR -->
      <div
        class="rc-stats-strip"
        role="group"
        aria-label="Ringkasan status dokumen"
      >
        <div class="rc-stats-pills">
          <button
            type="button"
            class="rc-stat-pill"
            :class="{ 'is-selected': filters.status === 'ALL' }"
            @click="selectStatusCard('ALL')"
          >
            <span>Total</span>
            <strong>{{ loading ? "—" : summaryCounts.total }}</strong>
          </button>
          <button
            type="button"
            class="rc-stat-pill rc-stat-pill--slate"
            :class="{ 'is-selected': filters.status === 'DRAFT' }"
            @click="selectStatusCard('DRAFT')"
          >
            <span>Draft</span>
            <strong>{{ loading ? "—" : summaryCounts.draft }}</strong>
          </button>
          <button
            type="button"
            class="rc-stat-pill rc-stat-pill--amber"
            :class="{ 'is-selected': filters.status === 'OPEN_SIGN' }"
            @click="selectStatusCard('OPEN_SIGN')"
          >
            <span>Menunggu TTD</span>
            <strong>{{ loading ? "—" : summaryCounts.pending }}</strong>
          </button>
          <button
            type="button"
            class="rc-stat-pill rc-stat-pill--emerald"
            :class="{ 'is-selected': filters.status === 'COMPLETED' }"
            @click="selectStatusCard('COMPLETED')"
          >
            <span>Selesai</span>
            <strong>{{ loading ? "—" : summaryCounts.completed }}</strong>
          </button>
        </div>

        <div class="rc-table-meta-inline">
          <span>
            Hasil: <strong>{{ filteredReceipts.length }}</strong
            >/{{ receipts.length }}
            <span v-if="summaryCounts.void > 0" class="rc-muted">
              · {{ summaryCounts.void }} void</span
            >
          </span>
          <span class="rc-muted rc-hide-xs">· Klik baris untuk detail</span>
        </div>
      </div>

      <v-data-table
        :headers="headers"
        :items="filteredReceipts"
        :loading="loading"
        :items-per-page="5"
        :items-per-page-options="[5, 10, 25, 50]"
        items-per-page-text="Baris per halaman"
        class="rc-data-table"
        @click:row="(_, row: any) => openDetailDialog(row.item.id)"
      >
        <template #loading>
          <div class="pa-6">
            <v-skeleton-loader type="table-row@5" />
          </div>
        </template>

        <template #no-data>
          <div class="rc-empty-state">
            <div class="rc-empty-state__icon">
              <v-icon
                :icon="
                  hasActiveTableFilter
                    ? 'mdi-file-search-outline'
                    : 'mdi-inbox-outline'
                "
                size="28"
              />
            </div>
            <h3>
              {{
                hasActiveTableFilter
                  ? "Tidak ada dokumen yang cocok"
                  : "Belum ada tanda terima"
              }}
            </h3>
            <p>
              {{
                hasActiveTableFilter
                  ? "Coba ubah kata kunci pencarian atau reset filter tipe/status."
                  : scope === "inbox"
                    ? "Dokumen yang dikirim ke akun Anda akan muncul di sini."
                    : "Mulai buat dokumen faktur atau serah terima barang baru."
              }}
            </p>
            <div
              class="d-flex align-center justify-center flex-wrap"
              style="gap: 8px"
            >
              <v-btn
                v-if="hasActiveTableFilter"
                variant="outlined"
                color="indigo-darken-2"
                size="small"
                class="text-none font-weight-bold rounded-lg"
                @click="resetTableFilters"
              >
                Reset Filter
              </v-btn>
              <v-btn
                v-else
                color="indigo-darken-2"
                variant="flat"
                size="small"
                prepend-icon="mdi-plus"
                class="text-none font-weight-bold rounded-lg"
                @click="openCreateDialog"
              >
                Buat Dokumen Pertama
              </v-btn>
            </div>
          </div>
        </template>

        <template #item.receipt_number="{ item }">
          <div class="rc-doc-cell">
            <div class="rc-doc-number">{{ item.receipt_number }}</div>
            <div class="rc-doc-sub">
              <span v-if="item.kode_spoint" class="rc-sp-badge">{{
                item.kode_spoint
              }}</span>
              <span class="rc-truncate">{{
                item.nama_spoint_snapshot || "Tanpa stock point"
              }}</span>
            </div>
          </div>
        </template>

        <template #item.parties="{ item }">
          <div class="rc-parties-cell">
            <div class="rc-party-line">
              <span class="rc-avatar-dot rc-avatar-dot--sender">{{
                getInitials(item.sender_name || item.sender_user_id)
              }}</span>
              <span class="rc-party-text">
                <span class="rc-party-role">Dari:</span>
                {{ item.sender_name || item.sender_user_id || "-" }}
              </span>
            </div>
            <div class="rc-party-line">
              <span class="rc-avatar-dot rc-avatar-dot--receiver">{{
                getInitials(receiverAccountLabel(item))
              }}</span>
              <span class="rc-party-text rc-muted">
                <span class="rc-party-role">Ke:</span>
                {{ receiverAccountLabel(item) }}
              </span>
            </div>
          </div>
        </template>

        <template #item.receipt_type="{ item }">
          <span
            class="rc-type-pill"
            :class="`rc-type-pill--${String(item.receipt_type || '').toLowerCase()}`"
          >
            <v-icon :icon="receiptTypeIcon(item.receipt_type)" size="13" />
            {{ receiptTypeLabel(item.receipt_type) }}
          </span>
          <div class="rc-item-count">
            {{ Number(item.item_count || 0) }} baris
          </div>
        </template>

        <template #item.total_amount="{ item }">
          <span class="rc-amount">{{ formatTableAmount(item) }}</span>
        </template>

        <template #item.status="{ item }">
          <span
            class="rc-status-badge"
            :class="`rc-status-badge--${String(item.status || '').toLowerCase()}`"
          >
            <span class="rc-status-dot" />
            {{ statusLabel(item.status) }}
          </span>
        </template>

        <template #item.created_at="{ item }">
          <span class="rc-date-cell">{{
            formatDate(item.created_at || item.createdAt)
          }}</span>
        </template>

        <template #item.actions="{ item }">
          <div class="rc-row-actions" @click.stop>
            <v-tooltip text="Buka Detail" location="top">
              <template #activator="{ props }">
                <v-btn
                  v-bind="props"
                  icon="mdi-eye-outline"
                  size="small"
                  variant="text"
                  color="indigo-darken-2"
                  @click="openDetailDialog(item.id)"
                />
              </template>
            </v-tooltip>

            <v-tooltip
              v-if="item.status === 'DRAFT' && isSenderMatch(item)"
              :text="
                Number(item.item_count || 0) > 0
                  ? 'Kirim ke Inbox Penerima'
                  : 'Isi faktur/barang dulu sebelum kirim'
              "
              location="top"
            >
              <template #activator="{ props }">
                <span v-bind="props" class="d-inline-flex">
                  <v-btn
                    icon="mdi-send-outline"
                    size="small"
                    variant="text"
                    color="indigo-darken-2"
                    :disabled="Number(item.item_count || 0) === 0"
                    :loading="sendingId === item.id"
                    @click="sendToInbox(item.id)"
                  />
                </span>
              </template>
            </v-tooltip>

            <v-tooltip
              v-if="
                item.status !== 'VOID' &&
                item.status !== 'COMPLETED' &&
                isSenderMatch(item)
              "
              text="Batalkan Dokumen (VOID)"
              location="top"
            >
              <template #activator="{ props }">
                <v-btn
                  v-bind="props"
                  icon="mdi-cancel"
                  size="small"
                  variant="text"
                  color="error"
                  @click="openVoidDialog(item)"
                />
              </template>
            </v-tooltip>
          </div>
        </template>
      </v-data-table>
    </v-card>

    <!-- DIALOG BUAT TANDA TERIMA BARU -->
    <v-dialog
      v-model="createDialog.show"
      max-width="620"
      persistent
      content-class="rc-dialog-content"
      class="rc-dialog-blur"
    >
      <v-card class="rc-modal-card elevation-8 bg-white">
        <div class="rc-modal-head">
          <div class="d-flex align-center" style="gap: 12px">
            <div class="rc-modal-icon rc-modal-icon--indigo">
              <v-icon icon="mdi-file-plus-outline" size="20" />
            </div>
            <div>
              <h3>Buat Tanda Terima Baru</h3>
              <p>
                Dokumen akan dibuat sebagai DRAFT atas nama akun &amp; lokasi
                Anda.
              </p>
            </div>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            @click="createDialog.show = false"
          />
        </div>

        <v-form ref="createFormRef" class="pa-5" @submit.prevent="submitCreate">
          <div class="mb-4">
            <label class="rc-field-label">Pilih Tipe Dokumen</label>
            <div class="rc-type-cards">
              <button
                v-for="opt in receiptTypeOptions"
                :key="opt.value"
                type="button"
                class="rc-type-card"
                :class="{ 'is-active': form.receipt_type === opt.value }"
                @click="form.receipt_type = opt.value"
              >
                <div class="rc-type-card__head">
                  <span class="rc-type-card__icon">
                    <v-icon :icon="opt.icon" size="18" />
                  </span>
                  <v-icon
                    v-if="form.receipt_type === opt.value"
                    icon="mdi-check-circle"
                    size="18"
                    color="indigo-darken-2"
                  />
                </div>
                <div class="rc-type-card__title">{{ opt.title }}</div>
                <div class="rc-type-card__desc">{{ opt.description }}</div>
              </button>
            </div>
          </div>

          <v-row dense>
            <v-col cols="12" class="mb-2">
              <label class="rc-field-label"
                >Lokasi / Stock Point Akun Anda (Otomatis)</label
              >
              <div
                class="rc-location-readonly"
                :class="{ 'is-warning': !resolvedSenderLocation }"
              >
                <v-icon
                  :icon="
                    resolvedSenderLocation
                      ? 'mdi-office-building-marker-outline'
                      : 'mdi-alert-circle-outline'
                  "
                  size="18"
                  :color="
                    resolvedSenderLocation ? 'indigo-darken-2' : 'warning'
                  "
                />
                <div class="rc-location-readonly__body">
                  <template v-if="resolvedSenderLocation">
                    <strong>
                      {{
                        [
                          resolvedSenderLocation.kode_spoint,
                          resolvedSenderLocation.nama_spoint,
                        ]
                          .filter(Boolean)
                          .join(" — ") || "Lokasi"
                      }}
                    </strong>
                    <span
                      v-if="
                        resolvedSenderLocation.nama_cab ||
                        resolvedSenderLocation.area
                      "
                    >
                      <template v-if="resolvedSenderLocation.nama_cab"
                        >Cabang {{ resolvedSenderLocation.nama_cab }}</template
                      >
                      <template
                        v-if="
                          resolvedSenderLocation.nama_cab &&
                          resolvedSenderLocation.area
                        "
                      >
                        ·
                      </template>
                      <template v-if="resolvedSenderLocation.area"
                        >Area {{ resolvedSenderLocation.area }}</template
                      >
                    </span>
                  </template>
                  <template v-else>
                    <strong>Lokasi akun belum terdeteksi</strong>
                    <span
                      >Pastikan profil user memiliki kode_spoint dan nama_spoint
                      yang valid.</span
                    >
                  </template>
                </div>
              </div>
            </v-col>
            <v-col cols="12" class="mb-2">
              <label class="rc-field-label">Akun Penerima (Wajib) *</label>
              <v-autocomplete
                v-model="form.receiver_user_id"
                :items="users"
                item-title="label"
                item-value="id"
                placeholder="Pilih akun user penerima"
                variant="outlined"
                density="comfortable"
                :rules="[(v: any) => !!v || 'Akun penerima wajib dipilih']"
                hide-details="auto"
              />
            </v-col>

            <v-col cols="12" class="mb-2">
              <label class="rc-field-label">Catatan Pengirim (Wajib) *</label>
              <v-textarea
                v-model="form.note"
                rows="2"
                placeholder="Tambahkan keterangan atau instruksi pengecekan untuk penerima..."
                variant="outlined"
                density="comfortable"
                auto-grow
                hide-details="auto"
                :rules="[
                  (v: any) =>
                    Boolean(String(v || '').trim()) ||
                    'Catatan tidak boleh kosong',
                ]"
              />
            </v-col>
          </v-row>

          <div class="rc-modal-foot">
            <v-btn
              variant="text"
              class="text-none font-weight-bold rounded-lg px-4"
              @click="createDialog.show = false"
            >
              Batal
            </v-btn>
            <v-btn
              color="indigo-darken-2"
              type="submit"
              variant="flat"
              class="text-none font-weight-bold rounded-lg px-6"
              prepend-icon="mdi-content-save-outline"
              :disabled="!resolvedSenderLocation"
              :loading="createDialog.saving"
            >
              Simpan Draft
            </v-btn>
          </div>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- DIALOG DETAIL DOKUMEN -->
    <v-dialog
      v-model="detailDialog.show"
      max-width="1560"
      width="96vw"
      scrollable
      content-class="rc-dialog-content"
      class="rc-dialog-blur"
    >
      <v-card class="rc-detail-card elevation-8 bg-white">
        <div v-if="detailDialog.loading" class="pa-8 text-center">
          <v-progress-circular
            indeterminate
            color="indigo-darken-2"
            size="36"
            width="3"
            class="mb-3"
          />
          <div class="text-body-2 font-weight-medium rc-muted">
            Memuat detail dokumen...
          </div>
        </div>

        <template v-else-if="activeReceipt">
          <div class="rc-detail-header">
            <div class="rc-detail-header__top">
              <div class="rc-detail-title-wrap">
                <div class="rc-detail-eyebrow">
                  <button
                    type="button"
                    class="rc-copy-chip"
                    title="Salin nomor dokumen"
                    @click="
                      copyText(
                        activeReceipt.receipt_number,
                        'Nomor dokumen disalin',
                      )
                    "
                  >
                    <span>{{ activeReceipt.receipt_number }}</span>
                    <v-icon icon="mdi-content-copy" size="12" />
                  </button>
                  <span
                    class="rc-type-pill"
                    :class="`rc-type-pill--${String(activeReceipt.receipt_type || '').toLowerCase()}`"
                  >
                    <v-icon
                      :icon="receiptTypeIcon(activeReceipt.receipt_type)"
                      size="12"
                    />
                    {{ receiptTypeLabel(activeReceipt.receipt_type) }}
                  </span>
                  <span
                    class="rc-status-badge"
                    :class="`rc-status-badge--${String(activeReceipt.status || '').toLowerCase()}`"
                  >
                    <span class="rc-status-dot" />
                    {{ statusLabel(activeReceipt.status) }}
                  </span>
                  <v-chip
                    v-if="outcomeBadge"
                    size="x-small"
                    variant="tonal"
                    :color="outcomeBadge.color"
                    class="font-weight-bold"
                  >
                    {{ outcomeBadge.label }}
                  </v-chip>
                </div>

                <div class="rc-detail-meta-strip">
                  <div class="rc-meta-item">
                    <v-icon icon="mdi-account-arrow-right-outline" size="14" />
                    <strong>{{
                      activeReceipt.sender_name ||
                      activeReceipt.sender_user_id ||
                      "-"
                    }}</strong>
                    <v-icon icon="mdi-arrow-right" size="13" class="rc-muted" />
                    <strong>{{ receiverAccountLabel(activeReceipt) }}</strong>
                  </div>
                  <div
                    v-if="
                      activeReceipt.kode_spoint ||
                      activeReceipt.nama_spoint_snapshot
                    "
                    class="rc-meta-item"
                  >
                    <v-icon icon="mdi-map-marker-outline" size="14" />
                    <span>{{
                      [
                        activeReceipt.kode_spoint,
                        activeReceipt.nama_spoint_snapshot,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    }}</span>
                  </div>
                  <div class="rc-meta-item">
                    <v-icon icon="mdi-format-list-numbered" size="14" />
                    <span
                      ><strong>{{ printRowCount }}</strong> baris</span
                    >
                  </div>
                  <div
                    v-if="
                      activeReceipt.receipt_type === 'INVOICE' ||
                      Number(activeReceipt.total_amount) > 0
                    "
                    class="rc-meta-item"
                  >
                    <v-icon icon="mdi-cash-multiple" size="14" />
                    <strong class="rc-tabular">{{
                      formatRupiah(
                        activeReceipt.total_amount,
                        activeReceipt.receipt_type === "INVOICE",
                      )
                    }}</strong>
                  </div>
                  <div
                    v-if="activeReceipt.due_return_date"
                    class="rc-meta-item"
                  >
                    <v-icon icon="mdi-calendar-alert-outline" size="14" />
                    <span
                      >Batas kembali:
                      <strong>{{
                        formatShortDate(activeReceipt.due_return_date)
                      }}</strong></span
                    >
                  </div>
                </div>
              </div>

              <div class="rc-detail-header__actions">
                <v-btn
                  v-if="
                    activeReceipt.status === 'DRAFT' &&
                    isSenderMatch(activeReceipt)
                  "
                  color="indigo-darken-2"
                  variant="flat"
                  size="small"
                  prepend-icon="mdi-send"
                  class="text-none font-weight-bold rounded-lg"
                  :disabled="printRowCount === 0"
                  :loading="sendingId === activeReceipt.id"
                  @click="sendToInbox(activeReceipt.id)"
                >
                  Kirim ke Inbox
                </v-btn>
                <v-btn
                  v-if="
                    activeReceipt.status !== 'VOID' &&
                    activeReceipt.status !== 'COMPLETED' &&
                    isSenderMatch(activeReceipt)
                  "
                  variant="tonal"
                  color="error"
                  size="small"
                  prepend-icon="mdi-cancel"
                  class="text-none font-weight-bold rounded-lg rc-hide-xs"
                  @click="openVoidDialog(activeReceipt)"
                >
                  Void
                </v-btn>
                <v-btn
                  variant="outlined"
                  color="indigo-darken-2"
                  size="small"
                  prepend-icon="mdi-printer-outline"
                  class="text-none font-weight-bold rounded-lg"
                  @click="printDoc"
                >
                  Cetak
                </v-btn>
                <v-btn
                  icon="mdi-close"
                  variant="text"
                  size="small"
                  @click="detailDialog.show = false"
                />
              </div>
            </div>

            <div
              v-if="printRowCount > 0 && activeReceipt.status !== 'DRAFT'"
              class="rc-progress-strip"
            >
              <div
                class="rc-progress-bar"
                role="img"
                :aria-label="`Progres pengecekan ${decidedPercent}%`"
              >
                <div
                  class="rc-progress-seg rc-progress-seg--accepted"
                  :style="{ width: `${linePct.accepted}%` }"
                />
                <div
                  class="rc-progress-seg rc-progress-seg--returned"
                  :style="{ width: `${linePct.returned}%` }"
                />
                <div
                  class="rc-progress-seg rc-progress-seg--rejected"
                  :style="{ width: `${linePct.rejected}%` }"
                />
              </div>
              <div class="rc-progress-legend">
                <span
                  ><i class="rc-dot rc-dot--accepted" /> Diterima
                  <strong>{{ lineSummary.accepted }}</strong></span
                >
                <span
                  ><i class="rc-dot rc-dot--returned" /> Dikembalikan
                  <strong>{{ lineSummary.returned }}</strong></span
                >
                <span
                  ><i class="rc-dot rc-dot--rejected" /> Ditolak
                  <strong>{{ lineSummary.rejected }}</strong></span
                >
                <span
                  ><i class="rc-dot rc-dot--pending" /> Belum Dicek
                  <strong>{{ lineSummary.pending }}</strong></span
                >
                <span class="rc-progress-pct"
                  >{{ decidedPercent }}% diperiksa</span
                >
              </div>
            </div>

            <div class="rc-detail-tabs">
              <button
                type="button"
                class="rc-tab-btn"
                :class="{ 'is-active': detailTab === 'lines' }"
                @click="detailTab = 'lines'"
              >
                <v-icon
                  :icon="
                    activeReceipt.receipt_type === 'INVOICE'
                      ? 'mdi-receipt-text-outline'
                      : 'mdi-package-variant-closed'
                  "
                  size="16"
                />
                <span>{{
                  activeReceipt.receipt_type === "INVOICE"
                    ? "Daftar Faktur"
                    : "Daftar Barang"
                }}</span>
                <span class="rc-tab-count">{{ printRowCount }}</span>
              </button>
              <button
                type="button"
                class="rc-tab-btn"
                :class="{ 'is-active': detailTab === 'logs' }"
                @click="detailTab = 'logs'"
              >
                <v-icon icon="mdi-history" size="16" />
                <span>Riwayat Aktivitas</span>
                <span class="rc-tab-count">{{ detailLogs.length }}</span>
              </button>
            </div>
          </div>

          <div class="rc-detail-body">
            <v-alert
              v-if="activeReceipt.status === 'VOID'"
              type="error"
              variant="tonal"
              density="comfortable"
              class="rounded-xl mb-4"
            >
              <strong>Dokumen ini telah dibatalkan (VOID).</strong>
              <span v-if="activeReceipt.void_reason">
                Alasan: {{ activeReceipt.void_reason }}</span
              >
            </v-alert>

            <template v-if="detailTab === 'lines'">
              <div
                v-if="
                  activeReceipt.receipt_type === 'INVOICE' &&
                  activeReceipt.status === 'DRAFT' &&
                  isSenderMatch(activeReceipt)
                "
                class="rc-subpanel mb-4"
              >
                <div class="rc-subpanel__head">
                  <div>
                    <h4>
                      <v-icon
                        icon="mdi-upload-outline"
                        size="17"
                        class="mr-1"
                        color="indigo-darken-2"
                      />
                      Impor Massal Faktur (CSV / TSV)
                    </h4>
                    <p>
                      Wajib sesuai template resmi, Maks. 2 MB &amp; 500 baris.
                    </p>
                  </div>
                  <v-btn
                    variant="text"
                    color="success"
                    size="small"
                    class="text-none font-weight-bold"
                    prepend-icon="mdi-download-outline"
                    @click="downloadTemplateCSV"
                  >
                    Unduh Template
                  </v-btn>
                </div>

                <v-file-input
                  v-model="bulkInvoice.file"
                  accept=".csv,.txt,.tsv"
                  label="Pilih file CSV faktur sesuai template"
                  prepend-icon=""
                  prepend-inner-icon="mdi-file-delimited-outline"
                  variant="outlined"
                  density="compact"
                  hide-details
                  class="bg-white"
                  @update:model-value="handleCSVFile"
                />

                <v-alert
                  v-if="bulkInvoice.error"
                  type="error"
                  variant="tonal"
                  density="compact"
                  class="mt-3 rounded-lg"
                >
                  {{ bulkInvoice.error }}
                </v-alert>

                <div v-if="bulkInvoice.rows.length" class="mt-3">
                  <div class="rc-preview-bar">
                    <div class="rc-preview-stats">
                      <span
                        >Siap impor:
                        <strong>{{ bulkInvoice.rows.length }}</strong>
                        faktur</span
                      >
                      <span>·</span>
                      <span
                        >Total nominal:
                        <strong class="rc-tabular">{{
                          formatRupiah(previewInvoiceTotal, true)
                        }}</strong></span
                      >
                      <span
                        v-if="bulkInvoice.skipped > 0"
                        class="rc-text-amber"
                      >
                        · {{ bulkInvoice.skipped }} baris bermasalah
                      </span>
                    </div>
                    <v-btn
                      color="success"
                      variant="flat"
                      size="small"
                      class="text-none font-weight-bold rounded-lg"
                      prepend-icon="mdi-database-import-outline"
                      :disabled="Boolean(bulkInvoice.error)"
                      :loading="bulkInvoice.loading"
                      @click="submitBulkInvoices"
                    >
                      Impor {{ bulkInvoice.rows.length }} Faktur
                    </v-btn>
                  </div>

                  <div class="rc-inner-table-wrap mt-2">
                    <v-table density="compact" class="rc-grid-table">
                      <thead>
                        <tr>
                          <th style="width: 110px">Cust Code</th>
                          <th>Customer</th>
                          <th>No. Invoice</th>
                          <th>Tgl. Invoice</th>
                          <th>Jatuh Tempo</th>
                          <th class="text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          v-for="(row, idx) in bulkInvoice.rows.slice(0, 5)"
                          :key="idx"
                        >
                          <td class="rc-nowrap">
                            <span class="rc-code-pill">{{
                              row.cust_cd || "-"
                            }}</span>
                          </td>
                          <td class="font-weight-medium rc-text-dark">
                            {{ row.cust_nm || "-" }}
                          </td>
                          <td class="font-weight-bold rc-text-dark rc-nowrap">
                            {{ row.no_invoice }}
                          </td>
                          <td class="rc-nowrap rc-tabular">
                            {{ formatShortDate(row.invoice_date) }}
                          </td>
                          <td class="rc-nowrap rc-tabular">
                            {{ formatShortDate(row.due_date) }}
                          </td>
                          <td
                            class="text-right font-weight-bold rc-tabular rc-nowrap"
                          >
                            {{ formatRupiah(row.nominal, true) }}
                          </td>
                        </tr>
                      </tbody>
                    </v-table>
                    <div
                      v-if="bulkInvoice.rows.length > 5"
                      class="rc-preview-more"
                    >
                      + {{ bulkInvoice.rows.length - 5 }} faktur lainnya akan
                      ikut diimpor
                    </div>
                  </div>
                </div>
              </div>

              <div
                v-if="
                  activeReceipt.receipt_type !== 'INVOICE' &&
                  activeReceipt.status === 'DRAFT' &&
                  isSenderMatch(activeReceipt)
                "
                class="rc-subpanel mb-4"
              >
                <div class="rc-subpanel__head">
                  <div>
                    <h4>
                      <v-icon
                        icon="mdi-playlist-plus"
                        size="18"
                        class="mr-1"
                        color="indigo-darken-2"
                      />
                      Tambah Barang / Perangkat
                    </h4>
                    <p>
                      Masukkan satu per satu ke antrean, lalu simpan sekaligus
                      ke dokumen.
                    </p>
                  </div>
                  <span v-if="pendingItems.length" class="rc-queue-badge">
                    {{ pendingItems.length }} di antrean
                  </span>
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
                      @keyup.enter="queueItemDraft"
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

                <div class="d-flex justify-end flex-wrap mt-3" style="gap: 8px">
                  <v-btn
                    variant="outlined"
                    color="indigo-darken-2"
                    size="small"
                    class="text-none font-weight-bold rounded-lg"
                    prepend-icon="mdi-plus"
                    :disabled="!itemDraft.item_name.trim()"
                    @click="queueItemDraft"
                  >
                    Tambah ke Antrean
                  </v-btn>
                  <v-btn
                    color="indigo-darken-2"
                    variant="flat"
                    size="small"
                    class="text-none font-weight-bold rounded-lg"
                    prepend-icon="mdi-content-save-outline"
                    :disabled="!pendingItems.length"
                    :loading="itemSaving"
                    @click="submitItems"
                  >
                    Simpan {{ pendingItems.length }} Item
                  </v-btn>
                </div>

                <div
                  v-if="pendingItems.length"
                  class="rc-inner-table-wrap mt-3"
                >
                  <v-table density="compact" class="rc-grid-table">
                    <thead>
                      <tr>
                        <th>Barang</th>
                        <th>Merk / SN</th>
                        <th class="text-right">Jumlah</th>
                        <th>Kondisi</th>
                        <th class="text-right" style="width: 64px">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(it, idx) in pendingItems" :key="idx">
                        <td class="font-weight-bold rc-text-dark">
                          {{ it.item_name }}
                        </td>
                        <td>
                          {{
                            [it.brand_model, it.serial_number]
                              .filter(Boolean)
                              .join(" / ") || "-"
                          }}
                        </td>
                        <td class="text-right rc-tabular rc-nowrap">
                          {{ it.qty }} {{ it.unit }}
                        </td>
                        <td>{{ conditionLabel(it.item_condition) }}</td>
                        <td class="text-right">
                          <v-btn
                            icon="mdi-delete-outline"
                            size="x-small"
                            variant="text"
                            color="error"
                            aria-label="Hapus dari antrean"
                            @click="pendingItems.splice(idx, 1)"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </v-table>
                </div>
              </div>

              <div class="rc-detail-toolbar mb-3">
                <v-text-field
                  v-model="detailSearch"
                  prepend-inner-icon="mdi-magnify"
                  :placeholder="
                    activeReceipt.receipt_type === 'INVOICE'
                      ? 'Cari cust code, customer, no. invoice, BPB, faktur pajak...'
                      : 'Cari nama barang, merk, SN, kode aset, catatan...'
                  "
                  variant="outlined"
                  density="compact"
                  hide-details
                  clearable
                  class="rc-search-input bg-white"
                />
                <div class="text-caption rc-muted">
                  Menampilkan <strong>{{ visibleDetailCount }}</strong> dari
                  <strong>{{ printRowCount }}</strong> baris
                  <span v-if="hasDetailFilter">
                    · Cetak tetap memuat seluruh baris</span
                  >
                </div>
              </div>

              <div
                v-if="activeReceipt.receipt_type === 'INVOICE'"
                class="rc-detail-table-wrap mb-4"
              >
                <v-table density="compact" fixed-header class="rc-grid-table">
                  <thead>
                    <tr>
                      <th style="width: 52px">#</th>
                      <th style="width: 112px">Tgl. Invoice</th>
                      <th style="width: 112px">Cust Code</th>
                      <th style="min-width: 185px">Customer</th>
                      <th style="min-width: 145px">No. Invoice</th>
                      <th style="width: 112px">Jatuh Tempo</th>
                      <th style="width: 105px">No. BPB / LPB</th>
                      <th style="width: 150px">Faktur Pajak</th>
                      <th class="text-right" style="width: 135px">Nominal</th>
                      <th style="min-width: 150px">Catatan</th>
                      <th style="min-width: 150px">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="inv in filteredDetailInvoices"
                      :key="inv.id"
                      :class="{ 'rc-row-match': hasDetailFilter }"
                    >
                      <td class="rc-muted rc-tabular">{{ inv.line_no }}</td>
                      <td class="rc-nowrap rc-tabular">
                        {{ formatShortDate(inv.invoice_date || inv.tanggal) }}
                      </td>
                      <td class="rc-nowrap">
                        <span class="rc-code-pill">{{
                          inv.cust_cd || "-"
                        }}</span>
                      </td>
                      <td class="font-weight-medium rc-text-dark">
                        {{ inv.cust_nm || "-" }}
                      </td>
                      <td class="font-weight-bold rc-text-dark rc-nowrap">
                        {{ inv.no_invoice }}
                      </td>
                      <td class="rc-nowrap rc-tabular">
                        {{ formatShortDate(inv.due_date) }}
                      </td>
                      <td class="rc-nowrap">{{ inv.no_bpb || "-" }}</td>
                      <td class="rc-mono-sm rc-nowrap">
                        {{ inv.no_faktur_pajak || "-" }}
                      </td>
                      <td
                        class="text-right font-weight-bold rc-tabular rc-nowrap"
                      >
                        {{ formatRupiah(inv.nominal, true) }}
                      </td>
                      <td>
                        <v-text-field
                          v-if="canConfirm"
                          v-model="inv.note"
                          density="compact"
                          variant="underlined"
                          hide-details
                          placeholder="Catatan..."
                        />
                        <span v-else>{{ inv.note || "-" }}</span>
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
                          style="min-width: 140px"
                        />
                        <span
                          v-else
                          class="rc-status-badge rc-status-badge--sm"
                          :class="`rc-status-badge--${String(inv.status || '').toLowerCase()}`"
                        >
                          <span class="rc-status-dot" />
                          {{ lineStatusLabel(inv.status) }}
                        </span>
                      </td>
                    </tr>
                    <tr v-if="!filteredDetailInvoices.length">
                      <td colspan="11" class="text-center rc-muted py-6">
                        {{
                          hasDetailFilter
                            ? "Tidak ada faktur yang cocok dengan pencarian."
                            : "Belum ada faktur pada dokumen ini."
                        }}
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <div v-else class="rc-detail-table-wrap mb-4">
                <v-table density="compact" fixed-header class="rc-grid-table">
                  <thead>
                    <tr>
                      <th style="width: 52px">#</th>
                      <th style="min-width: 190px">Nama Barang</th>
                      <th style="min-width: 140px">Merk / Tipe</th>
                      <th style="min-width: 150px">Seri / Aset</th>
                      <th class="text-right" style="width: 105px">Jumlah</th>
                      <th style="width: 105px">Kondisi</th>
                      <th style="min-width: 150px">Catatan</th>
                      <th style="min-width: 150px">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="it in filteredDetailItems"
                      :key="it.id"
                      :class="{ 'rc-row-match': hasDetailFilter }"
                    >
                      <td class="rc-muted rc-tabular">{{ it.line_no }}</td>
                      <td class="font-weight-bold rc-text-dark">
                        {{ it.item_name }}
                      </td>
                      <td>{{ it.brand_model || "-" }}</td>
                      <td class="rc-mono-sm">
                        {{
                          [it.serial_number, it.asset_tag]
                            .filter(Boolean)
                            .join(" / ") || "-"
                        }}
                      </td>
                      <td class="text-right rc-tabular rc-nowrap">
                        {{ it.qty }} {{ it.unit || "UNIT" }}
                      </td>
                      <td>
                        <v-chip
                          size="x-small"
                          variant="tonal"
                          :color="conditionColor(it.item_condition)"
                          class="font-weight-bold"
                        >
                          {{ conditionLabel(it.item_condition) }}
                        </v-chip>
                      </td>
                      <td>
                        <v-text-field
                          v-if="canConfirm"
                          v-model="it.note"
                          density="compact"
                          variant="underlined"
                          hide-details
                          placeholder="Catatan..."
                        />
                        <span v-else>{{ it.note || "-" }}</span>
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
                          style="min-width: 140px"
                        />
                        <span
                          v-else
                          class="rc-status-badge rc-status-badge--sm"
                          :class="`rc-status-badge--${String(it.status || '').toLowerCase()}`"
                        >
                          <span class="rc-status-dot" />
                          {{ lineStatusLabel(it.status) }}
                        </span>
                      </td>
                    </tr>
                    <tr v-if="!filteredDetailItems.length">
                      <td colspan="8" class="text-center rc-muted py-6">
                        {{
                          hasDetailFilter
                            ? "Tidak ada barang yang cocok dengan pencarian."
                            : "Belum ada barang pada dokumen ini."
                        }}
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <div
                v-if="
                  activeReceipt.note && !activeReceipt.signature_receiver_path
                "
                class="rc-note-box mb-4"
              >
                <v-icon
                  icon="mdi-note-text-outline"
                  size="16"
                  color="indigo-darken-2"
                />
                <div>
                  <span class="rc-note-box__label">Catatan Dokumen</span>
                  <p>{{ activeReceipt.note }}</p>
                </div>
              </div>

              <div
                v-if="activeReceipt.signature_receiver_path"
                class="rc-cert-card"
              >
                <div class="rc-cert-card__info">
                  <div class="rc-cert-badge">
                    <v-icon icon="mdi-shield-check-outline" size="15" />
                    Bukti Tanda Tangan Digital
                  </div>
                  <div class="rc-cert-row">
                    <span>Kode Verifikasi</span>
                    <button
                      type="button"
                      class="rc-copy-chip"
                      @click="
                        copyText(
                          activeReceipt.verification_code,
                          'Kode verifikasi disalin',
                        )
                      "
                    >
                      <span>{{ activeReceipt.verification_code || "-" }}</span>
                      <v-icon icon="mdi-content-copy" size="11" />
                    </button>
                  </div>
                  <div class="rc-cert-row">
                    <span>Waktu Tanda Tangan</span>
                    <strong>{{
                      formatDateTime(activeReceipt.signed_at)
                    }}</strong>
                  </div>
                  <div v-if="activeReceipt.note" class="rc-cert-row">
                    <span>Catatan</span>
                    <strong>{{ activeReceipt.note }}</strong>
                  </div>
                </div>

                <div class="rc-cert-card__sig">
                  <img
                    :src="
                      resolveAssetUrl(activeReceipt.signature_receiver_path)
                    "
                    alt="Tanda tangan penerima"
                  />
                  <div class="rc-cert-card__line" />
                  <div class="rc-cert-card__role">Penerima</div>
                  <div class="rc-cert-card__name">
                    {{ receiverAccountLabel(activeReceipt) }}
                  </div>
                </div>
              </div>
            </template>

            <template v-else>
              <div v-if="!detailLogs.length" class="rc-empty-state py-8">
                <div class="rc-empty-state__icon">
                  <v-icon icon="mdi-history" size="26" />
                </div>
                <h3>Belum ada riwayat aktivitas</h3>
                <p>
                  Semua perubahan status dokumen akan tercatat secara otomatis
                  di sini.
                </p>
              </div>

              <div v-else class="rc-git-dots">
                <div
                  v-for="(log, idx) in detailLogs"
                  :key="log.id ?? idx"
                  class="rc-git-dots__row"
                  :class="[
                    `is-${logAccent(log.action)}`,
                    {
                      'is-head': idx === 0,
                      'is-last': idx === detailLogs.length - 1,
                    },
                  ]"
                >
                  <div class="rc-git-dots__track" aria-hidden="true">
                    <span class="rc-git-dots__node" />
                  </div>

                  <div class="rc-git-dots__body">
                    <div class="rc-git-dots__head">
                      <span class="rc-git-dots__title">{{
                        logActionLabel(log.action)
                      }}</span>
                      <span class="rc-git-dots__time">{{
                        formatDateTime(log.created_at)
                      }}</span>
                    </div>
                    <div class="rc-git-dots__meta">
                      <span>
                        Oleh: <strong>{{ log.actor_name || "Sistem" }}</strong>
                      </span>
                      <span v-if="log.meta_json?.item_count">
                        · {{ log.meta_json.item_count }} baris</span
                      >
                      <span v-if="log.meta_json?.imported_count">
                        · {{ log.meta_json.imported_count }} faktur diimpor</span
                      >
                      <span v-if="log.meta_json?.void_reason">
                        · Alasan: {{ log.meta_json.void_reason }}</span
                      >
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </div>

          <div v-if="canConfirm" class="rc-sign-footer">
            <div class="rc-sign-footer__head">
              <div>
                <span class="rc-sign-title"
                  >Konfirmasi &amp; Tanda Tangan Penerima</span
                >
                <span
                  v-if="activeReceipt.signature_receiver_path"
                  class="rc-reused-sig-badge"
                >
                  <v-icon icon="mdi-check-circle-outline" size="12" />
                  TTD tersimpan tersedia (opsional gambar ulang)
                </span>
              </div>
              <div class="d-flex flex-wrap" style="gap: 6px">
                <v-btn
                  size="x-small"
                  variant="tonal"
                  color="success"
                  class="text-none font-weight-bold"
                  prepend-icon="mdi-check-all"
                  @click="acceptAllLines"
                >
                  Terima Semua
                </v-btn>
                <v-btn
                  size="x-small"
                  variant="tonal"
                  color="error"
                  class="text-none font-weight-bold"
                  prepend-icon="mdi-close-box-multiple-outline"
                  @click="rejectAllLines"
                >
                  Tolak Semua
                </v-btn>
              </div>
            </div>

            <div class="rc-sign-footer__grid">
              <div class="rc-canvas-wrap">
                <canvas
                  ref="sigCanvas"
                  width="400"
                  height="120"
                  class="rc-sig-canvas"
                  @pointerdown="startDraw"
                  @pointermove="draw"
                  @pointerup="stopDraw"
                  @pointercancel="stopDraw"
                  @pointerleave="stopDraw"
                />
                <span v-if="!hasDrawnSignature" class="rc-sig-placeholder">
                  <v-icon icon="mdi-draw" size="15" />
                  Tanda tangan di sini
                </span>
                <button
                  v-if="hasDrawnSignature"
                  type="button"
                  class="rc-sig-clear-btn"
                  title="Hapus tanda tangan"
                  @click="clearCanvas"
                >
                  <v-icon icon="mdi-eraser" size="14" />
                  Hapus
                </button>
              </div>

              <div class="rc-sign-controls">
                <v-text-field
                  v-model="confirmDialog.note"
                  label="Catatan Penerimaan (opsional)"
                  variant="outlined"
                  density="compact"
                  class="bg-white mb-2"
                  hide-details
                />
                <div class="rc-sign-btns">
                  <v-btn
                    size="small"
                    variant="tonal"
                    color="orange-darken-2"
                    class="text-none font-weight-bold rounded-lg"
                    prepend-icon="mdi-content-save-outline"
                    :disabled="allLinesDecided"
                    :loading="confirmDialog.savingProgress"
                    @click="saveProgress"
                  >
                    Simpan Progres
                  </v-btn>
                  <v-btn
                    size="small"
                    :color="confirmButtonColor"
                    variant="flat"
                    class="text-none font-weight-bold rounded-lg"
                    prepend-icon="mdi-draw-pen"
                    :disabled="hasPendingLines"
                    :loading="confirmDialog.loading"
                    @click="submitConfirm"
                  >
                    {{ confirmButtonLabel }}
                  </v-btn>
                </div>
              </div>
            </div>
          </div>

          <div
            v-else-if="
              ['PENDING_SIGN', 'PARTIAL'].includes(activeReceipt.status)
            "
            class="rc-info-footer"
          >
            <v-alert
              type="info"
              variant="tonal"
              density="compact"
              class="mb-0 rounded-lg"
            >
              Dokumen menunggu pengecekan &amp; tanda tangan akun penerima
              (<strong>{{ receiverAccountLabel(activeReceipt) }}</strong
              >).
            </v-alert>
          </div>
        </template>
      </v-card>
    </v-dialog>

    <!-- DIALOG VOID -->
    <v-dialog
      v-model="voidDialog.show"
      max-width="440"
      persistent
      content-class="rc-dialog-content"
      class="rc-dialog-blur"
    >
      <v-card class="rc-modal-card elevation-8 bg-white pa-5">
        <div class="d-flex align-start mb-3" style="gap: 12px">
          <div class="rc-modal-icon rc-modal-icon--error">
            <v-icon icon="mdi-alert-outline" size="22" />
          </div>
          <div>
            <h3 class="rc-void-title">Batalkan Dokumen (VOID)</h3>
            <p class="rc-void-desc">
              Dokumen
              <strong>{{ voidDialog.item?.receipt_number }}</strong> akan
              dibatalkan dan tidak dapat ditandatangani lagi.
            </p>
          </div>
        </div>
        <v-textarea
          v-model="voidDialog.reason"
          label="Alasan Pembatalan *"
          placeholder="Contoh: Salah pilih cabang / duplikat dokumen..."
          rows="2"
          variant="outlined"
          density="comfortable"
          hide-details
          class="mb-4"
        />
        <div class="d-flex justify-end" style="gap: 8px">
          <v-btn
            variant="text"
            class="text-none font-weight-bold rounded-lg"
            @click="voidDialog.show = false"
            >Batal</v-btn
          >
          <v-btn
            color="error"
            variant="flat"
            class="text-none font-weight-bold rounded-lg px-5"
            :loading="voidDialog.loading"
            @click="executeVoid"
          >
            Ya, Batalkan
          </v-btn>
        </div>
      </v-card>
    </v-dialog>

    <!-- TOAST NOTIFICATION -->
    <v-snackbar
      v-model="toast.show"
      :color="toast.color"
      location="top right"
      :timeout="toast.timeout"
      elevation="6"
      rounded="lg"
      max-width="420"
    >
      <div class="d-flex align-center justify-space-between" style="gap: 10px">
        <div class="d-flex align-center" style="gap: 8px">
          <v-icon :icon="toast.icon" size="19" />
          <span class="text-body-2 font-weight-medium">{{
            toast.message
          }}</span>
        </div>
        <v-btn
          icon="mdi-close"
          size="x-small"
          variant="text"
          color="white"
          aria-label="Tutup notifikasi"
          @click="toast.show = false"
        />
      </div>
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick } from "vue";
import { useNuxtApp, useRuntimeConfig } from "#imports";

definePageMeta({ layout: "admin", middleware: ["auth-menu"] });

interface UserLocationInfo {
  stock_point_id: number | null;
  kode_spoint: string;
  nama_spoint: string;
  nama_cab: string;
  area: string;
}

const { $api } = useNuxtApp();
const config = useRuntimeConfig();
const apiBaseRaw = String((config.public as any)?.apiBase || "");
const apiOrigin = apiBaseRaw.replace(/\/api\/?$/, "");

const resolveAssetUrl = (assetPath?: string | null) => {
  if (!assetPath) return "";
  if (/^(https?:\/\/|data:|blob:)/i.test(assetPath)) return assetPath;
  if (!apiOrigin)
    return assetPath.startsWith("/") ? assetPath : `/${assetPath}`;
  return `${apiOrigin}${assetPath.startsWith("/") ? assetPath : `/${assetPath}`}`;
};

const receiptTypeOptions = [
  {
    title: "Faktur",
    value: "INVOICE",
    icon: "mdi-receipt-text-outline",
    description: "Penyerahan dokumen tagihan / faktur dengan impor CSV massal.",
  },
  {
    title: "Serah Terima",
    value: "HANDOVER",
    icon: "mdi-swap-horizontal-bold",
    description:
      "Penyerahan, Pengiriman, Tanda terima atau pengalihan tanggung jawab barang / perangkat.",
  },
];
const receiptTypeFilterOptions = [
  { title: "Semua Tipe", value: "ALL" },
  ...receiptTypeOptions.map(({ title, value }) => ({ title, value })),
];

const statusFilterOptions = [
  { title: "Semua Status", value: "ALL" },
  { title: "Menunggu TTD & Sebagian", value: "OPEN_SIGN" },
  { title: "Draft", value: "DRAFT" },
  { title: "Menunggu TTD", value: "PENDING_SIGN" },
  { title: "Sebagian", value: "PARTIAL" },
  { title: "Selesai", value: "COMPLETED" },
  { title: "Dibatalkan (VOID)", value: "VOID" },
];

const receiptTypeLabel = (t?: string | null) =>
  ({
    INVOICE: "Faktur",
    HANDOVER: "Serah Terima",
    LOAN: "Peminjaman",
    RETURN: "Pengembalian",
    SERVICE: "Servis",
  })[String(t || "").toUpperCase()] ||
  t ||
  "-";

const receiptTypeIcon = (t?: string | null) =>
  ({
    INVOICE: "mdi-receipt-text-outline",
    HANDOVER: "mdi-swap-horizontal",
    LOAN: "mdi-hand-extended-outline",
    RETURN: "mdi-keyboard-return",
    SERVICE: "mdi-wrench-outline",
  })[String(t || "").toUpperCase()] || "mdi-file-document-outline";

const statusLabel = (s?: string | null) =>
  ({
    DRAFT: "Draft",
    PENDING_SIGN: "Menunggu TTD",
    PARTIAL: "Sebagian",
    COMPLETED: "Selesai",
    VOID: "Dibatalkan",
  })[String(s || "").toUpperCase()] ||
  s ||
  "-";

const lineStatusOptions = [
  { title: "Belum Dicek", value: "PENDING" },
  { title: "Diterima", value: "ACCEPTED" },
  { title: "Ditolak", value: "REJECTED" },
  { title: "Dikembalikan", value: "RETURNED" },
];
const lineStatusLabel = (s?: string | null) =>
  ({
    PENDING: "Belum Dicek",
    ACCEPTED: "Diterima",
    REJECTED: "Ditolak",
    RETURNED: "Dikembalikan",
  })[String(s || "").toUpperCase()] ||
  s ||
  "-";

const conditionOptions = [
  { title: "Baik", value: "GOOD" },
  { title: "Rusak", value: "DAMAGED" },
  { title: "Perlu Cek", value: "NEED_CHECK" },
];
const conditionLabel = (v?: string | null) =>
  ({
    GOOD: "Baik",
    DAMAGED: "Rusak",
    NEED_CHECK: "Perlu Cek",
  })[String(v || "").toUpperCase()] ||
  v ||
  "-";

const conditionColor = (v?: string | null) =>
  ({
    GOOD: "success",
    DAMAGED: "error",
    NEED_CHECK: "warning",
  })[String(v || "").toUpperCase()] || "grey";

const logActionLabel = (action?: string | null) =>
  ({
    CREATED: "Dokumen Dibuat (DRAFT)",
    SENT: "Dikirim ke Inbox Penerima",
    ITEMS_ADDED: "Barang / Perangkat Ditambahkan",
    INVOICES_IMPORTED: "Faktur Massal Diimpor",
    BULK_IMPORTED: "Faktur Massal Diimpor",
    PARTIAL_SIGNED: "Progres Disimpan (Sebagian)",
    COMPLETED: "Selesai & Ditandatangani",
    VOIDED: "Dokumen Dibatalkan (VOID)",
  })[String(action || "").toUpperCase()] ||
  action ||
  "Aktivitas";

const logAccent = (action?: string | null) =>
  ({
    CREATED: "slate",
    SENT: "indigo",
    ITEMS_ADDED: "indigo",
    INVOICES_IMPORTED: "indigo",
    BULK_IMPORTED: "indigo",
    PARTIAL_SIGNED: "amber",
    COMPLETED: "emerald",
    VOIDED: "error",
  })[String(action || "").toUpperCase()] || "indigo";

const receipts = ref<any[]>([]);
const users = ref<any[]>([]);
const sendingId = ref<string | null>(null);
const currentUser = ref<{
  id: string | null;
  username: string | null;
  email: string | null;
  stock_point_id: number | null;
  kode_spoint: string;
  nama_spoint: string;
  nama_cab: string;
  area: string;
}>({
  id: null,
  username: null,
  email: null,
  stock_point_id: null,
  kode_spoint: "",
  nama_spoint: "",
  nama_cab: "",
  area: "",
});
const loading = ref(true);
const searchQuery = ref("");
const scope = ref<"inbox" | "sent">("inbox");
const filters = reactive({ receipt_type: "ALL", status: "ALL" });

const toast = reactive({
  show: false,
  message: "",
  color: "indigo-darken-2",
  icon: "mdi-check-circle-outline",
  timeout: 1800,
});

const showToast = (message: string, type: "success" | "error" = "success") => {
  toast.show = false;
  nextTick(() => {
    toast.message = message;
    toast.color = type === "success" ? "indigo-darken-2" : "error";
    toast.icon =
      type === "success"
        ? "mdi-check-circle-outline"
        : "mdi-alert-circle-outline";
    toast.timeout = type === "success" ? 1800 : 3500;
    toast.show = true;
  });
};

const copyText = async (
  value?: string | null,
  successMsg = "Disalin ke clipboard",
) => {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(String(value));
    showToast(successMsg);
  } catch {
    showToast("Gagal menyalin teks", "error");
  }
};

const switchScope = async (nextScope: "inbox" | "sent") => {
  if (scope.value === nextScope) return;
  scope.value = nextScope;
  filters.status = "ALL";
  await fetchReceipts();
};

const selectStatusCard = (statusKey: string) => {
  if (statusKey === "ALL") {
    filters.status = "ALL";
    return;
  }
  filters.status = filters.status === statusKey ? "ALL" : statusKey;
};

const hasActiveTableFilter = computed(
  () =>
    Boolean((searchQuery.value || "").trim()) ||
    filters.receipt_type !== "ALL" ||
    filters.status !== "ALL",
);

const resetTableFilters = () => {
  searchQuery.value = "";
  filters.receipt_type = "ALL";
  filters.status = "ALL";
};

const headers = [
  { title: "No. Dokumen", key: "receipt_number", minWidth: "220px" },
  {
    title: "Pihak Terkait",
    key: "parties",
    minWidth: "210px",
    sortable: false,
  },
  { title: "Tipe", key: "receipt_type", width: "140px" },
  {
    title: "Total Nominal",
    key: "total_amount",
    align: "end" as const,
    width: "155px",
  },
  { title: "Status", key: "status", width: "145px" },
  { title: "Dibuat", key: "created_at", width: "115px" },
  {
    title: "Aksi",
    key: "actions",
    align: "end" as const,
    sortable: false,
    width: "115px",
  },
];

const createFormRef = ref<any>(null);
const createDialog = reactive({ show: false, saving: false });
const form = reactive({
  receipt_type: "INVOICE",
  receiver_user_id: null as any,
  stock_point_id: null as number | null,
  kode_spoint: "",
  nama_spoint_snapshot: "",
  area_snapshot: "",
  note: "",
});

const resolvedSenderLocation = computed<UserLocationInfo | null>(() => {
  const u = currentUser.value;
  const kode = (u.kode_spoint || "").trim();
  const nama = (u.nama_spoint || u.nama_cab || "").trim();
  if (!kode && !nama) return null;

  return {
    stock_point_id: u.stock_point_id,
    kode_spoint: kode,
    nama_spoint: nama,
    nama_cab: u.nama_cab,
    area: u.area,
  };
});

const syncFormWithSenderLocation = () => {
  const loc = resolvedSenderLocation.value;
  form.stock_point_id = loc?.stock_point_id ?? null;
  form.kode_spoint = loc?.kode_spoint ?? "";
  form.nama_spoint_snapshot = loc?.nama_spoint ?? "";
  form.area_snapshot = loc?.area ?? "";
};

const detailDialog = reactive({ show: false, loading: false });
const voidDialog = reactive({
  show: false,
  item: null as any,
  reason: "",
  loading: false,
});

const anyDialogOpen = computed(
  () => createDialog.show || detailDialog.show || voidDialog.show,
);

const detailTab = ref<"lines" | "logs">("lines");
const activeReceipt = ref<any>(null);
const detailInvoices = ref<any[]>([]);
const detailItems = ref<any[]>([]);
const detailLogs = ref<any[]>([]);
const detailSearch = ref("");
const hasDetailFilter = computed(() =>
  Boolean((detailSearch.value || "").trim()),
);

const isInvoiceMatch = (inv: any) => {
  const q = (detailSearch.value || "").trim().toLowerCase();
  if (!q) return true;
  return [
    inv.line_no,
    inv.no_invoice,
    inv.cust_cd,
    inv.cust_nm,
    inv.no_bpb,
    inv.no_faktur_pajak,
    inv.note,
  ]
    .filter((v) => v !== null && v !== undefined)
    .some((v) => String(v).toLowerCase().includes(q));
};

const isItemMatch = (it: any) => {
  const q = (detailSearch.value || "").trim().toLowerCase();
  if (!q) return true;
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
    it.status,
  ]
    .filter((v) => v !== null && v !== undefined)
    .some((v) => String(v).toLowerCase().includes(q));
};

const filteredDetailInvoices = computed(() =>
  detailInvoices.value.filter(isInvoiceMatch),
);
const filteredDetailItems = computed(() =>
  detailItems.value.filter(isItemMatch),
);
const visibleDetailCount = computed(() =>
  activeReceipt.value?.receipt_type === "INVOICE"
    ? filteredDetailInvoices.value.length
    : filteredDetailItems.value.length,
);
const printRowCount = computed(() =>
  !activeReceipt.value
    ? 0
    : activeReceipt.value.receipt_type === "INVOICE"
      ? detailInvoices.value.length
      : detailItems.value.length,
);

const lineSummary = computed(() => {
  const rows =
    activeReceipt.value?.receipt_type === "INVOICE"
      ? detailInvoices.value
      : detailItems.value;
  return rows.reduce(
    (acc, r) => {
      if (r.status === "PENDING") acc.pending++;
      else if (r.status === "ACCEPTED") acc.accepted++;
      else if (r.status === "REJECTED") acc.rejected++;
      else if (r.status === "RETURNED") acc.returned++;
      return acc;
    },
    { pending: 0, accepted: 0, rejected: 0, returned: 0 },
  );
});

const linePct = computed(() => {
  const total = printRowCount.value || 1;
  return {
    accepted: (lineSummary.value.accepted / total) * 100,
    returned: (lineSummary.value.returned / total) * 100,
    rejected: (lineSummary.value.rejected / total) * 100,
  };
});
const decidedPercent = computed(() => {
  if (!printRowCount.value) return 0;
  return Math.round(
    ((printRowCount.value - lineSummary.value.pending) / printRowCount.value) *
      100,
  );
});

const hasPendingLines = computed(() => lineSummary.value.pending > 0);
const allLinesDecided = computed(
  () => printRowCount.value > 0 && !hasPendingLines.value,
);

const outcomeBadge = computed(() => {
  if (
    !activeReceipt.value ||
    activeReceipt.value.status !== "COMPLETED" ||
    !printRowCount.value
  )
    return null;
  const { rejected, returned } = lineSummary.value;
  if (rejected === printRowCount.value)
    return { label: "Semua Ditolak", color: "error" };
  if (returned === printRowCount.value)
    return { label: "Semua Dikembalikan", color: "warning" };
  if (rejected > 0 || returned > 0)
    return { label: "Sebagian Retur/Ditolak", color: "orange-darken-2" };
  return { label: "Diterima Lengkap", color: "success" };
});

const confirmButtonLabel = computed(() => {
  const { accepted, rejected, returned } = lineSummary.value;
  if (printRowCount.value > 0 && rejected === printRowCount.value)
    return "Tolak & Selesai";
  if (printRowCount.value > 0 && returned === printRowCount.value)
    return "Kembalikan & Selesai";
  if (accepted > 0 && (rejected > 0 || returned > 0))
    return "Konfirmasi Sebagian";
  return "Setujui & TTD Final";
});

const confirmButtonColor = computed(() => {
  const { rejected, returned } = lineSummary.value;
  if (printRowCount.value > 0 && rejected === printRowCount.value)
    return "error";
  if (printRowCount.value > 0 && returned === printRowCount.value)
    return "warning";
  return "indigo-darken-2";
});

const itemDraft = reactive({
  item_name: "",
  brand_model: "",
  serial_number: "",
  asset_tag: "",
  qty: 1,
  unit: "UNIT",
  item_condition: "GOOD",
  note: "",
});
const pendingItems = ref<any[]>([]);
const itemSaving = ref(false);
const bulkInvoice = reactive({
  file: null as any,
  rows: [] as any[],
  skipped: 0,
  error: "",
  loading: false,
});
const confirmDialog = reactive({
  note: "",
  loading: false,
  savingProgress: false,
});
const sigCanvas = ref<HTMLCanvasElement | null>(null);
const hasDrawnSignature = ref(false);
let drawing = false;

const isSenderMatch = (receipt: any) => {
  if (!receipt) return false;
  const sId =
    receipt.sender_user_id != null ? String(receipt.sender_user_id) : "";
  if (currentUser.value.id && sId && sId === currentUser.value.id) return true;
  const sUser = String(receipt.sender_username || "").toLowerCase();
  if (
    currentUser.value.username &&
    sUser &&
    sUser === currentUser.value.username
  )
    return true;
  const sEmail = String(receipt.sender_email || "").toLowerCase();
  return Boolean(
    currentUser.value.email && sEmail && sEmail === currentUser.value.email,
  );
};

const isReceiverMatch = (receipt: any) => {
  if (!receipt) return false;
  const rId =
    receipt.receiver_user_id != null ? String(receipt.receiver_user_id) : "";
  if (currentUser.value.id && rId && rId === currentUser.value.id) return true;
  const rUser = String(receipt.receiver_username || "").toLowerCase();
  if (
    currentUser.value.username &&
    rUser &&
    rUser === currentUser.value.username
  )
    return true;
  const rEmail = String(receipt.receiver_email || "").toLowerCase();
  return Boolean(
    currentUser.value.email && rEmail && rEmail === currentUser.value.email,
  );
};

const canConfirm = computed(() =>
  Boolean(
    activeReceipt.value &&
    isReceiverMatch(activeReceipt.value) &&
    ["PENDING_SIGN", "PARTIAL"].includes(activeReceipt.value.status) &&
    printRowCount.value > 0,
  ),
);

const filteredReceipts = computed(() => {
  const q = (searchQuery.value || "").trim().toLowerCase();
  return receipts.value.filter((item) => {
    if (
      filters.receipt_type !== "ALL" &&
      item.receipt_type !== filters.receipt_type
    )
      return false;
    if (
      filters.status === "OPEN_SIGN" &&
      !["PENDING_SIGN", "PARTIAL"].includes(item.status)
    )
      return false;
    if (
      filters.status !== "ALL" &&
      filters.status !== "OPEN_SIGN" &&
      item.status !== filters.status
    )
      return false;
    if (!q) return true;
    return [
      item.receipt_number,
      item.nama_spoint_snapshot,
      item.kode_spoint,
      item.sender_name,
      item.sender_username,
      item.receiver_name,
      item.receiver_username,
      item.note,
    ]
      .filter((v) => v !== null && v !== undefined)
      .some((v) => String(v).toLowerCase().includes(q));
  });
});

const summaryCounts = computed(() =>
  receipts.value.reduce(
    (acc, r) => {
      acc.total++;
      if (r.status === "DRAFT") acc.draft++;
      if (["PENDING_SIGN", "PARTIAL"].includes(r.status)) acc.pending++;
      if (r.status === "COMPLETED") acc.completed++;
      if (r.status === "VOID") acc.void++;
      return acc;
    },
    { total: 0, draft: 0, pending: 0, completed: 0, void: 0 },
  ),
);

const previewInvoiceTotal = computed(() =>
  bulkInvoice.rows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0),
);
const extractError = (err: any, fallback: string) => {
  const data = err?.data || err?.response?._data;
  const base = data?.message || data?.error || err?.message || fallback;
  const details = Array.isArray(data?.errors)
    ? data.errors.slice(0, 5).join(" | ")
    : "";
  return details ? `${base} (${details})` : base;
};
const formatRupiah = (val: any, showZero = false) => {
  if (val === null || val === undefined || val === "") return "-";
  const num = Number(val);
  if (!Number.isFinite(num)) return "-";
  if (num === 0 && !showZero) return "-";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
};

const formatTableAmount = (item: any) =>
  formatRupiah(
    item?.total_amount,
    item?.receipt_type === "INVOICE" && Number(item?.item_count || 0) > 0,
  );

const parseSafeDate = (dateStr?: any): Date | null => {
  if (!dateStr) return null;
  const raw = String(dateStr).trim();
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    return new Date(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]) - 1,
      Number(dmyMatch[1]),
    );
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parts = raw.split("-").map(Number);
    return new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDmyDate = (dateStr?: any): string | null => {
  if (!dateStr) return null;
  const raw = String(dateStr).trim();
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    return `${String(dmyMatch[1]).padStart(2, "0")}/${String(dmyMatch[2]).padStart(2, "0")}/${dmyMatch[3]}`;
  }
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const d = parseSafeDate(raw);
  if (!d) return null;
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

const formatShortDate = (dateStr?: any) => formatDmyDate(dateStr) || "-";

const formatDate = (dateStr?: any) => formatDmyDate(dateStr) || "-";

const formatDateTime = (dateStr?: any) => {
  const d = parseSafeDate(dateStr);
  return d
    ? d.toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";
};

const getInitials = (name?: any) => {
  const s = String(name || "").trim();
  if (!s) return "?";
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length > 1)
    return `${parts[0]![0] || ""}${parts[1]![0] || ""}`.toUpperCase();
  return s.slice(0, 2).toUpperCase();
};

const receiverAccountLabel = (receipt: any) =>
  !receipt
    ? "Penerima"
    : receipt.receiver_name ||
      receipt.receiver_username ||
      receipt.receiver_user_id ||
      "Penerima";

const fetchMeAndUsers = async () => {
  try {
    const rawUserData = localStorage.getItem("user_data");
    if (rawUserData) {
      const parsed = JSON.parse(rawUserData);
      const u = parsed?.user || parsed;
      const sp = u?.stock_point || u?.stockPoint || null;
      const uid = u?.id ?? u?.user_id ?? u?.userId ?? null;
      const spIdRaw = u?.stock_point_id ?? sp?.id ?? null;
      currentUser.value = {
        id: uid !== null && uid !== undefined ? String(uid) : null,
        username: u?.username ? String(u.username).toLowerCase() : null,
        email: u?.email ? String(u.email).toLowerCase() : null,
        stock_point_id:
          spIdRaw !== null && spIdRaw !== "" && Number.isFinite(Number(spIdRaw))
            ? Number(spIdRaw)
            : null,
        kode_spoint: String(u?.kode_spoint ?? sp?.kode_spoint ?? "").trim(),
        nama_spoint: String(u?.nama_spoint ?? sp?.nama_spoint ?? "").trim(),
        nama_cab: String(u?.nama_cab ?? sp?.nama_cab ?? "").trim(),
        area: String(u?.area ?? sp?.area ?? "").trim(),
      };
    }

    const meRes: any = await $api("/auth/me", { method: "GET" }).catch(
      () => null,
    );
    const me = meRes?.data?.user || meRes?.user || meRes?.data || null;
    if (me) {
      const sp = me?.stock_point || me?.stockPoint || null;
      const spIdRaw =
        me?.stock_point_id ?? sp?.id ?? currentUser.value.stock_point_id;
      currentUser.value = {
        id: me?.id != null ? String(me.id) : currentUser.value.id,
        username: me?.username
          ? String(me.username).toLowerCase()
          : currentUser.value.username,
        email: me?.email
          ? String(me.email).toLowerCase()
          : currentUser.value.email,
        stock_point_id:
          spIdRaw !== null && spIdRaw !== "" && Number.isFinite(Number(spIdRaw))
            ? Number(spIdRaw)
            : null,
        kode_spoint: String(
          me?.kode_spoint ?? sp?.kode_spoint ?? currentUser.value.kode_spoint,
        ).trim(),
        nama_spoint: String(
          me?.nama_spoint ?? sp?.nama_spoint ?? currentUser.value.nama_spoint,
        ).trim(),
        nama_cab: String(
          me?.nama_cab ?? sp?.nama_cab ?? currentUser.value.nama_cab,
        ).trim(),
        area: String(me?.area ?? sp?.area ?? currentUser.value.area).trim(),
      };
      try {
        localStorage.setItem("user_data", JSON.stringify(me));
      } catch {
        // Abaikan jika storage penuh atau diblokir
      }
    }

    const usersRes: any = await $api("/users/approvers", {
      method: "GET",
    }).catch(() => null);
    const rawUsers =
      usersRes?.data || (Array.isArray(usersRes) ? usersRes : []);
    users.value = rawUsers.map((u: any) => {
      const baseLabel = u.email
        ? `${u.name || u.username} (${u.email})`
        : u.name || u.username;
      const locLabel = [u.kode_spoint, u.nama_spoint || u.nama_cab]
        .filter(Boolean)
        .join(" - ");
      return {
        id: u.id,
        stock_point_id: u.stock_point_id ?? null,
        label: locLabel ? `${baseLabel} · ${locLabel}` : baseLabel,
      };
    });
  } catch (err) {
    console.error("Gagal memuat user:", err);
  }
};

const fetchReceipts = async () => {
  loading.value = true;
  try {
    const params = new URLSearchParams({
      scope: scope.value,
      receipt_type: "ALL",
      status: "ALL",
    });
    const endpoint =
      scope.value === "inbox"
        ? `/receipts/inbox?${params}`
        : `/receipts?${params}`;
    const res: any = await $api(endpoint, { method: "GET" });
    receipts.value = res?.success
      ? res.data || []
      : Array.isArray(res)
        ? res
        : res?.data || [];
  } catch (err: any) {
    showToast(extractError(err, "Gagal memuat daftar tanda terima"), "error");
  } finally {
    loading.value = false;
  }
};

const openCreateDialog = () => {
  form.receipt_type = "INVOICE";
  form.receiver_user_id = null;
  form.note = "";
  syncFormWithSenderLocation();
  createDialog.show = true;
  nextTick(() => createFormRef.value?.resetValidation?.());
};

const submitCreate = async () => {
  const validation = await createFormRef.value?.validate?.();
  if (validation && !validation.valid) return;
  if (!form.receiver_user_id)
    return showToast("Akun penerima wajib dipilih", "error");
  if (!String(form.note || "").trim())
    return showToast("Catatan pengirim wajib diisi", "error");

  syncFormWithSenderLocation();
  if (!resolvedSenderLocation.value) {
    return showToast(
      "Lokasi / Stock Point akun Anda belum terdaftar.",
      "error",
    );
  }

  createDialog.saving = true;
  try {
    const res: any = await $api("/receipts", {
      method: "POST",
      body: {
        receipt_type: form.receipt_type,
        receiver_user_id: form.receiver_user_id,
        stock_point_id: form.stock_point_id,
        kode_spoint: form.kode_spoint || null,
        nama_spoint_snapshot: form.nama_spoint_snapshot || null,
        area_snapshot: form.area_snapshot || null,
        note: form.note.trim() || null,
      },
    });
    createDialog.show = false;
    showToast("Draft tanda terima berhasil dibuat!");
    if (scope.value !== "sent") {
      scope.value = "sent";
    }
    await fetchReceipts();
    const createdId = res?.data?.id || res?.id;
    if (createdId) await openDetailDialog(createdId);
  } catch (err: any) {
    showToast(extractError(err, "Gagal membuat draft tanda terima"), "error");
  } finally {
    createDialog.saving = false;
  }
};

const openDetailDialog = async (id: string) => {
  detailDialog.show = true;
  detailDialog.loading = true;
  detailTab.value = "lines";
  try {
    const res: any = await $api(`/receipts/${id}`, { method: "GET" });
    const payload = res?.data || res;
    activeReceipt.value = payload.receipt || payload;
    detailInvoices.value = (payload.invoices || []).map((inv: any) => ({
      ...inv,
    }));
    detailItems.value = (payload.items || []).map((it: any) => ({ ...it }));
    detailLogs.value = payload.logs || [];
    detailSearch.value = "";
    pendingItems.value = [];
    bulkInvoice.file = null;
    bulkInvoice.rows = [];
    bulkInvoice.skipped = 0;
    bulkInvoice.error = "";
    confirmDialog.note = "";
    await nextTick();
    clearCanvas();
  } catch (err: any) {
    detailDialog.show = false;
    showToast(extractError(err, "Gagal memuat detail tanda terima"), "error");
  } finally {
    detailDialog.loading = false;
  }
};

const queueItemDraft = () => {
  if (!itemDraft.item_name.trim()) return;
  const qty = Math.max(1, Number(itemDraft.qty) || 1);
  pendingItems.value.push({
    item_name: itemDraft.item_name.trim(),
    brand_model: itemDraft.brand_model.trim() || null,
    serial_number: itemDraft.serial_number.trim() || null,
    asset_tag: itemDraft.asset_tag.trim() || null,
    qty,
    unit: itemDraft.unit.trim() || "UNIT",
    item_condition: itemDraft.item_condition || "GOOD",
    note: itemDraft.note.trim() || null,
  });
  itemDraft.item_name = "";
  itemDraft.brand_model = "";
  itemDraft.serial_number = "";
  itemDraft.asset_tag = "";
  itemDraft.qty = 1;
  itemDraft.item_condition = "GOOD";
  itemDraft.note = "";
};

const submitItems = async () => {
  if (!activeReceipt.value || !pendingItems.value.length) return;
  itemSaving.value = true;
  try {
    await $api(`/receipts/${activeReceipt.value.id}/items`, {
      method: "POST",
      body: { items: pendingItems.value },
    });
    showToast(`Berhasil menyimpan ${pendingItems.value.length} item!`);
    await openDetailDialog(activeReceipt.value.id);
    await fetchReceipts();
  } catch (err: any) {
    showToast(extractError(err, "Gagal menyimpan item"), "error");
  } finally {
    itemSaving.value = false;
  }
};

const sendToInbox = async (id: string) => {
  sendingId.value = id;
  try {
    await $api(`/receipts/${id}/send`, { method: "POST" });
    showToast("Tanda terima dikirim ke inbox penerima!");
    await fetchReceipts();
    if (activeReceipt.value?.id === id) await openDetailDialog(id);
  } catch (err: any) {
    showToast(extractError(err, "Gagal mengirim ke inbox"), "error");
  } finally {
    sendingId.value = null;
  }
};

const downloadTemplateCSV = () => {
  const csv = [
    "cust_cd,cust_nm,no_invoice,invoice_date,due_date,no_bpb,no_faktur_pajak,nominal,note",
    'C001,"Toko Maju, PT",INV-2026-0001,18/12/2026,17/01/2027,BPB-01,010.001-26.00000001,1500000,Cek fisik',
  ].join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "template_tanda_terima_faktur.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_CSV_ROWS = 1000;
const REQUIRED_CSV_FIELDS = ["cust_cd", "no_invoice"] as const;

const splitCsvLine = (line: string, delimiter: string): string[] => {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
};

const buildDmyDate = (y: number, m: number, d: number): string | null => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${String(y).padStart(4, "0")}`;
};

const detectSlashOrDashOrder = (samples: string[]): "DMY" | "MDY" => {
  let dmyScore = 0;
  let mdyScore = 0;

  for (const raw of samples) {
    const m = raw.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmyScore += 2;
    if (b > 12 && a <= 12) mdyScore += 2;
  }

  return mdyScore > dmyScore ? "MDY" : "DMY";
};

const parseFlexibleDateToDmy = (
  raw: any,
  order: "DMY" | "MDY",
): { ok: boolean; dmy: string | null } => {
  const s = String(raw ?? "").trim();
  if (!s) return { ok: true, dmy: null };

  const isoMatch = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (isoMatch) {
    const dmy = buildDmyDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
    return dmy ? { ok: true, dmy } : { ok: false, dmy: null };
  }

  const dmMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmMatch) {
    let year = Number(dmMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const p1 = Number(dmMatch[1]);
    const p2 = Number(dmMatch[2]);
    const day = order === "MDY" ? p2 : p1;
    const month = order === "MDY" ? p1 : p2;
    const dmy = buildDmyDate(year, month, day);
    return dmy ? { ok: true, dmy } : { ok: false, dmy: null };
  }

  return { ok: false, dmy: null };
};

const parseStrictNominal = (raw: any): { ok: boolean; value: number } => {
  const original = String(raw ?? "").trim();
  if (!original) return { ok: false, value: 0 };
  if (/[a-zA-Z@#$%^&*_=+<>?\\|~`]/.test(original))
    return { ok: false, value: 0 };

  let s = original.replace(/rp/gi, "").replace(/\s+/g, "");
  if (s.includes(",") && s.includes(".")) {
    s =
      s.lastIndexOf(",") > s.lastIndexOf(".")
        ? s.replace(/\./g, "").replace(",", ".")
        : s.replace(/,/g, "");
  } else if (s.includes(",") && !s.includes(".")) {
    const parts = s.split(",");
    s =
      parts.length === 2 && parts[1]!.length <= 2
        ? s.replace(",", ".")
        : s.replace(/,/g, "");
  } else if (s.split(".").length > 2) {
    s = s.replace(/\./g, "");
  }

  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false, value: 0 };
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, value: 0 };
  return { ok: true, value: n };
};

const CSV_HEADER_ALIASES: Record<string, string> = {
  cust_cd: "cust_cd",
  kode_cust: "cust_cd",
  customer_code: "cust_cd",
  cust_nm: "cust_nm",
  nama_cust: "cust_nm",
  customer: "cust_nm",
  customer_name: "cust_nm",
  no_invoice: "no_invoice",
  invoice_no: "no_invoice",
  nomor_invoice: "no_invoice",
  invoice_date: "invoice_date",
  tgl_invoice: "invoice_date",
  tanggal_invoice: "invoice_date",
  tanggal: "invoice_date",
  due_date: "due_date",
  jatuh_tempo: "due_date",
  tgl_jatuh_tempo: "due_date",
  no_bpb: "no_bpb",
  bpb: "no_bpb",
  no_faktur_pajak: "no_faktur_pajak",
  faktur_pajak: "no_faktur_pajak",
  nominal: "nominal",
  amount: "nominal",
  total: "nominal",
  note: "note",
  catatan: "note",
};

const parseCSVText = (
  rawText: string,
): {
  rows: any[];
  skipped: number;
  errors: string[];
} => {
  const cleanText = rawText.replace(/^\uFEFF/, "");
  const lines = cleanText.split(/\r\n|\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) {
    return {
      rows: [],
      skipped: 0,
      errors: ["File harus memiliki header template dan minimal 1 baris data."],
    };
  }
  if (lines.length - 1 > MAX_CSV_ROWS) {
    return {
      rows: [],
      skipped: 0,
      errors: [`Maksimal ${MAX_CSV_ROWS} baris faktur per impor.`],
    };
  }

  const headerLine = lines[0]!;
  const delimiter = headerLine.includes("\t")
    ? "\t"
    : headerLine.split(";").length > headerLine.split(",").length
      ? ";"
      : ",";

  const rawHeaders = splitCsvLine(headerLine, delimiter).map((c) =>
    c.toLowerCase().replace(/\s+/g, "_"),
  );
  const mappedHeaders = rawHeaders.map((c) => CSV_HEADER_ALIASES[c] || null);

  const recognizedCount = mappedHeaders.filter(Boolean).length;
  const missingRequired = REQUIRED_CSV_FIELDS.filter(
    (req) => !mappedHeaders.includes(req),
  );
  const unknownHeaders = rawHeaders.filter((_, idx) => !mappedHeaders[idx]);

  const errors: string[] = [];
  if (recognizedCount < 3 || missingRequired.length > 0) {
    errors.push(
      "Format header tidak sesuai template. Pastikan menggunakan template yang benar.",
    );
    return { rows: [], skipped: 0, errors };
  }
  if (unknownHeaders.length > 0) {
    errors.push(`Kolom tidak dikenal: ${unknownHeaders.join(", ")}.`);
    return { rows: [], skipped: 0, errors };
  }

  const dateSamples: string[] = [];
  const parsedRawRows: Array<{ lineNum: number; obj: Record<string, any> }> =
    [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    const lineNum = i + 1;
    const cols = splitCsvLine(line, delimiter);
    const obj: Record<string, any> = {};
    mappedHeaders.forEach((mapped, idx) => {
      if (mapped) obj[mapped] = cols[idx] ?? "";
    });
    parsedRawRows.push({ lineNum, obj });
    if (obj.invoice_date) dateSamples.push(String(obj.invoice_date));
    if (obj.due_date) dateSamples.push(String(obj.due_date));
  }

  const detectedOrder = detectSlashOrDashOrder(dateSamples);
  const rows: any[] = [];
  const seenInvoices = new Set<string>();
  let skipped = 0;

  for (const { lineNum, obj } of parsedRawRows) {
    const custCd = String(obj.cust_cd || "").trim();
    const noInvoice = String(obj.no_invoice || "").trim();
    const nominalCheck = parseStrictNominal(obj.nominal);

    if (!custCd || !noInvoice) {
      skipped++;
      errors.push(`Baris ${lineNum}: cust_cd atau no_invoice kosong.`);
      continue;
    }

    const dupKey = `${custCd.toLowerCase()}::${noInvoice.toLowerCase()}`;
    if (seenInvoices.has(dupKey)) {
      skipped++;
      errors.push(
        `Baris ${lineNum}: duplikat no_invoice "${noInvoice}" untuk cust "${custCd}".`,
      );
      continue;
    }
    seenInvoices.add(dupKey);

    if (!nominalCheck.ok) {
      skipped++;
      errors.push(
        `Baris ${lineNum}: nominal "${obj.nominal || ""}" tidak valid.`,
      );
      continue;
    }

    const invDate = parseFlexibleDateToDmy(obj.invoice_date, detectedOrder);
    if (!invDate.ok) {
      skipped++;
      errors.push(
        `Baris ${lineNum}: invoice_date "${obj.invoice_date || ""}" tidak valid.`,
      );
      continue;
    }

    const dueDate = parseFlexibleDateToDmy(obj.due_date, detectedOrder);
    if (!dueDate.ok) {
      skipped++;
      errors.push(
        `Baris ${lineNum}: due_date "${obj.due_date || ""}" tidak valid.`,
      );
      continue;
    }

    rows.push({
      cust_cd: custCd,
      cust_nm: String(obj.cust_nm || "").trim(),
      no_invoice: noInvoice,
      invoice_date: invDate.dmy,
      due_date: dueDate.dmy,
      no_bpb: String(obj.no_bpb || "").trim() || null,
      no_faktur_pajak: String(obj.no_faktur_pajak || "").trim() || null,
      nominal: nominalCheck.value,
      note: String(obj.note || "").trim() || null,
    });
  }

  return { rows, skipped, errors };
};

const handleCSVFile = (fileInput: any) => {
  const file = Array.isArray(fileInput) ? fileInput[0] : fileInput;
  bulkInvoice.error = "";
  bulkInvoice.rows = [];
  bulkInvoice.skipped = 0;
  if (!file) return;

  const fileName = String(file.name || "").toLowerCase();
  if (!/\.(csv|tsv|txt)$/.test(fileName)) {
    bulkInvoice.error =
      "Ekstensi file harus .csv, .tsv, atau .txt sesuai template.";
    bulkInvoice.file = null;
    return;
  }

  if (typeof file.size === "number" && file.size > MAX_CSV_BYTES) {
    bulkInvoice.error = "Ukuran file melebihi batas maksimal 2 MB.";
    bulkInvoice.file = null;
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => {
    bulkInvoice.error =
      "File gagal dibaca. Pastikan file berformat CSV/TSV yang valid.";
  };
  reader.onload = (e) => {
    const raw = String(e.target?.result || "");
    if (
      raw.includes("\0") ||
      /^\s*<!doctype html|^\s*<html|^\s*\{/i.test(raw)
    ) {
      bulkInvoice.error =
        "Konten file bukan CSV valid (terdeteksi HTML/JSON/biner).";
      bulkInvoice.rows = [];
      return;
    }

    const { rows, skipped, errors } = parseCSVText(raw);
    if (errors.length > 0) {
      bulkInvoice.error = errors.slice(0, 5).join(" | ");
      bulkInvoice.rows = [];
      bulkInvoice.skipped = skipped;
      return;
    }

    bulkInvoice.rows = rows;
    bulkInvoice.skipped = skipped;
  };
  reader.readAsText(file);
};

const submitBulkInvoices = async () => {
  if (!activeReceipt.value || !bulkInvoice.rows.length || bulkInvoice.error)
    return;
  bulkInvoice.loading = true;
  try {
    const payloadRows = bulkInvoice.rows.map((r) => ({
      ...r,
      invoice_date: formatDmyDate(r.invoice_date),
      due_date: formatDmyDate(r.due_date),
    }));
    await $api(`/receipts/${activeReceipt.value.id}/invoices/bulk`, {
      method: "POST",
      body: { rows: payloadRows },
    });
    showToast(`Berhasil mengimpor ${bulkInvoice.rows.length} faktur!`);
    await openDetailDialog(activeReceipt.value.id);
    await fetchReceipts();
  } catch (err: any) {
    showToast(extractError(err, "Gagal impor faktur"), "error");
  } finally {
    bulkInvoice.loading = false;
  }
};

const acceptAllLines = () =>
  (activeReceipt.value?.receipt_type === "INVOICE"
    ? detailInvoices.value
    : detailItems.value
  ).forEach((r) => {
    r.status = "ACCEPTED";
  });
const rejectAllLines = () =>
  (activeReceipt.value?.receipt_type === "INVOICE"
    ? detailInvoices.value
    : detailItems.value
  ).forEach((r) => {
    r.status = "REJECTED";
  });

const getCanvasPos = (e: PointerEvent) => {
  const canvas = sigCanvas.value!;
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width ? canvas.width / rect.width : 1;
  const scaleY = rect.height ? canvas.height / rect.height : 1;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
};

const startDraw = (e: PointerEvent) => {
  if (!sigCanvas.value) return;
  drawing = true;
  hasDrawnSignature.value = true;
  sigCanvas.value.setPointerCapture?.(e.pointerId);
  const ctx = sigCanvas.value.getContext("2d")!;
  const { x, y } = getCanvasPos(e);
  ctx.beginPath();
  ctx.moveTo(x, y);
};

const draw = (e: PointerEvent) => {
  if (!drawing || !sigCanvas.value) return;
  const ctx = sigCanvas.value.getContext("2d")!;
  const { x, y } = getCanvasPos(e);
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0f172a";
  ctx.lineTo(x, y);
  ctx.stroke();
};

const stopDraw = (e: PointerEvent) => {
  drawing = false;
  if (sigCanvas.value?.hasPointerCapture?.(e.pointerId)) {
    sigCanvas.value.releasePointerCapture(e.pointerId);
  }
};

const clearCanvas = () => {
  hasDrawnSignature.value = false;
  if (!sigCanvas.value) return;
  sigCanvas.value
    .getContext("2d")!
    .clearRect(0, 0, sigCanvas.value.width, sigCanvas.value.height);
};

const isCanvasBlank = (canvas: HTMLCanvasElement | null) => {
  if (!canvas) return true;
  const data = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false;
  return true;
};

const buildDecisionsPayload = () =>
  (activeReceipt.value?.receipt_type === "INVOICE"
    ? detailInvoices.value
    : detailItems.value
  ).map((row) => ({
    id: row.id,
    status: row.status,
    note: row.note || null,
  }));

const saveProgress = async () => {
  if (!activeReceipt.value) return;
  if (allLinesDecided.value) {
    return showToast(
      "Semua baris sudah diputuskan. Klik tombol konfirmasi final.",
      "error",
    );
  }
  confirmDialog.savingProgress = true;
  try {
    const signatureBase64 = isCanvasBlank(sigCanvas.value)
      ? null
      : sigCanvas.value?.toDataURL("image/png") || null;
    await $api(`/receipts/${activeReceipt.value.id}/confirm`, {
      method: "POST",
      body: {
        note: confirmDialog.note.trim() || null,
        signature_base64: signatureBase64,
        decisions: buildDecisionsPayload(),
      },
    });
    showToast("Progres pengecekan disimpan (Sebagian).");
    await openDetailDialog(activeReceipt.value.id);
    await fetchReceipts();
  } catch (err: any) {
    showToast(extractError(err, "Gagal menyimpan progres"), "error");
  } finally {
    confirmDialog.savingProgress = false;
  }
};

const submitConfirm = async () => {
  if (!activeReceipt.value) return;
  if (hasPendingLines.value)
    return showToast(
      "Selesaikan semua baris sebelum konfirmasi final.",
      "error",
    );

  const blank = isCanvasBlank(sigCanvas.value);
  if (blank && !activeReceipt.value.signature_receiver_path) {
    return showToast("Tanda tangan penerima wajib diisi.", "error");
  }

  confirmDialog.loading = true;
  try {
    const signatureBase64 = blank
      ? null
      : sigCanvas.value?.toDataURL("image/png") || null;
    await $api(`/receipts/${activeReceipt.value.id}/confirm`, {
      method: "POST",
      body: {
        note: confirmDialog.note.trim() || null,
        signature_base64: signatureBase64,
        decisions: buildDecisionsPayload(),
      },
    });
    showToast("Tanda terima berhasil dikonfirmasi & ditandatangani!");
    await openDetailDialog(activeReceipt.value.id);
    await fetchReceipts();
  } catch (err: any) {
    showToast(extractError(err, "Gagal konfirmasi tanda terima"), "error");
  } finally {
    confirmDialog.loading = false;
  }
};

const openVoidDialog = (item: any) => {
  voidDialog.item = item;
  voidDialog.reason = "";
  voidDialog.show = true;
};

const executeVoid = async () => {
  if (!voidDialog.item || !voidDialog.reason.trim()) {
    return showToast("Alasan pembatalan wajib diisi", "error");
  }
  voidDialog.loading = true;
  try {
    await $api(`/receipts/${voidDialog.item.id}/void`, {
      method: "POST",
      body: { void_reason: voidDialog.reason.trim() },
    });
    const voidedId = voidDialog.item.id;
    voidDialog.show = false;
    showToast("Tanda terima berhasil dibatalkan!");
    await fetchReceipts();
    if (detailDialog.show && activeReceipt.value?.id === voidedId) {
      await openDetailDialog(voidedId);
    }
  } catch (err: any) {
    showToast(extractError(err, "Gagal membatalkan dokumen"), "error");
  } finally {
    voidDialog.loading = false;
  }
};

const escapeHtml = (v: any) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const toDataUrlSafe = async (url: string) => {
  if (!url || url.startsWith("data:")) return url;
  try {
    const resp = await fetch(url, { credentials: "include" });
    if (!resp.ok) return url;
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || url));
      reader.onerror = () => resolve(url);
      reader.readAsDataURL(blob);
    });
  } catch {
    return url;
  }
};

const printDoc = async () => {
  const r = activeReceipt.value;
  if (!r) return;
  const isInvoice = r.receipt_type === "INVOICE";
  const sigUrl = r.signature_receiver_path
    ? await toDataUrlSafe(resolveAssetUrl(r.signature_receiver_path))
    : "";
  const docCreatedAt = formatDate(r.created_at || r.createdAt);
  const printedAt = formatDate(new Date().toISOString());
  const typeLabel = receiptTypeLabel(r.receipt_type);
  const rowsForPrint = isInvoice ? detailInvoices.value : detailItems.value;

  const tableHtml = isInvoice
    ? `<table><thead><tr><th>#</th><th>Tgl. Invoice</th><th>Cust Code</th><th>Customer</th><th>No. Invoice</th><th>Jatuh Tempo</th><th>No. BPB / LPB</th><th>Faktur Pajak</th><th class="num">Nominal</th><th>Catatan</th><th>Status</th></tr></thead><tbody>${rowsForPrint.map((inv, i) => `<tr><td class="num">${inv.line_no ?? i + 1}</td><td class="nowrap">${escapeHtml(formatShortDate(inv.invoice_date || inv.tanggal))}</td><td class="mono nowrap">${escapeHtml(inv.cust_cd || "-")}</td><td>${escapeHtml(inv.cust_nm || "-")}</td><td class="nowrap"><strong>${escapeHtml(inv.no_invoice || "-")}</strong></td><td class="nowrap">${escapeHtml(formatShortDate(inv.due_date))}</td><td class="nowrap">${escapeHtml(inv.no_bpb || "-")}</td><td class="mono nowrap">${escapeHtml(inv.no_faktur_pajak || "-")}</td><td class="num nowrap">${escapeHtml(formatRupiah(inv.nominal, true))}</td><td>${escapeHtml(inv.note || "-")}</td><td class="nowrap">${escapeHtml(lineStatusLabel(inv.status))}</td></tr>`).join("")}</tbody></table>`
    : `<table><thead><tr><th>#</th><th>Nama Barang</th><th>Merk / Tipe</th><th>Seri / Aset</th><th class="num">Jumlah</th><th>Kondisi</th><th>Catatan</th><th>Status</th></tr></thead><tbody>${rowsForPrint.map((it, i) => `<tr><td class="num">${it.line_no ?? i + 1}</td><td><strong>${escapeHtml(it.item_name || "-")}</strong></td><td>${escapeHtml(it.brand_model || "-")}</td><td class="mono">${escapeHtml([it.serial_number, it.asset_tag].filter(Boolean).join(" / ") || "-")}</td><td class="num nowrap">${escapeHtml(`${it.qty ?? 0} ${it.unit || "UNIT"}`)}</td><td class="nowrap">${escapeHtml(conditionLabel(it.item_condition))}</td><td>${escapeHtml(it.note || "-")}</td><td class="nowrap">${escapeHtml(lineStatusLabel(it.status))}</td></tr>`).join("")}</tbody></table>`;

  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(r.receipt_number || "BAST")}</title><style>@page{size:A4 landscape;margin:10mm;}*{box-sizing:border-box;}body{margin:0;font-family:Inter,system-ui,sans-serif;color:#0f172a;font-size:9pt;}.header{display:table;width:100%;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:8px;}.header-left{display:table-cell;}.header-right{display:table-cell;text-align:right;font-size:8.5pt;}h2{margin:2px 0;font-size:12pt;}.parties{display:table;width:100%;font-size:8.5pt;margin-bottom:6px;}.parties>div{display:table-cell;}.parties>div:nth-child(2){text-align:center;}.parties>div:nth-child(3){text-align:right;}table{width:100%;border-collapse:collapse;font-size:8pt;margin-bottom:12px;}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top;}th{background:#f8fafc;color:#334155;font-weight:700;}tbody tr:nth-child(even) td{background:#fcfcfd;}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;}td.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:7.6pt;}td.nowrap{white-space:nowrap;}.footer-wrap{break-inside:avoid;}.footer-table{width:100%;border:1px solid #cbd5e1;border-collapse:collapse;}.footer-table td{padding:10px 12px;vertical-align:top;}.sign-cell{width:31%;text-align:center;border-left:1px solid #e2e8f0;}.sig-img{height:56px;display:block;margin:4px auto;}.sig-space{height:56px;}.sig-name{border-top:1px solid #0f172a;padding-top:4px;font-weight:700;display:inline-block;min-width:170px;}</style></head><body><div class="header"><div class="header-left"><div style="font-weight:700;color:#334155">${escapeHtml(r.receipt_number)}</div><h2>BERITA ACARA SERAH TERIMA (${escapeHtml(typeLabel)})</h2><div>Stock Point: <strong>${escapeHtml([r.kode_spoint, r.nama_spoint_snapshot].filter(Boolean).join(" - ") || "-")}</strong> | Status: <strong>${escapeHtml(statusLabel(r.status))}</strong></div></div><div class="header-right"><div>Tgl. Dokumen: <strong>${escapeHtml(docCreatedAt)}</strong></div><div>Baris: <strong>${rowsForPrint.length}</strong></div><div>Total: <strong>${escapeHtml(formatRupiah(r.total_amount, isInvoice))}</strong></div></div></div><div class="parties"><div>Pengirim: <strong>${escapeHtml(r.sender_name || r.sender_user_id || "-")}</strong></div><div>Penerima: <strong>${escapeHtml(receiverAccountLabel(r))}</strong></div><div>Cetak: <strong>${escapeHtml(printedAt)}</strong></div></div>${tableHtml}<div class="footer-wrap"><table class="footer-table"><tr><td style="width:38%"><strong>Verifikasi</strong><br/>Kode: <strong>${escapeHtml(r.verification_code || "-")}</strong><br/>Waktu: <strong>${escapeHtml(formatDateTime(r.signed_at))}</strong>${r.note ? `<br/>Catatan: ${escapeHtml(r.note)}` : ""}</td><td class="sign-cell"><strong>Pengirim</strong><div class="sig-space"></div><div class="sig-name">${escapeHtml(r.sender_name || r.sender_user_id || "________")}</div></td><td class="sign-cell"><strong>Penerima</strong>${sigUrl ? `<img class="sig-img" src="${escapeHtml(sigUrl)}"/>` : '<div class="sig-space"></div>'}<div class="sig-name">${escapeHtml(receiverAccountLabel(r))}</div></td></tr></table></div></body></html>`;

  const iframe = document.createElement("iframe");
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;";
  document.body.appendChild(iframe);
  const cleanup = () =>
    setTimeout(() => iframe.parentNode?.removeChild(iframe), 500);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  const win = iframe.contentWindow;
  if (!doc || !win) return cleanup();
  doc.open();
  doc.write(html);
  doc.close();
  const triggerPrint = () => {
    win.onafterprint = cleanup;
    win.focus();
    win.print();
    setTimeout(cleanup, 15000);
  };
  const img = doc.querySelector("img");
  if (img && !img.complete) {
    img.addEventListener("load", triggerPrint, { once: true });
    img.addEventListener("error", triggerPrint, { once: true });
  } else {
    setTimeout(triggerPrint, 180);
  }
};

onMounted(async () => {
  await fetchMeAndUsers();
  syncFormWithSenderLocation();
  await fetchReceipts();
});
</script>

<style scoped>
.rc-page {
  --rc-primary: #3949ab;
  --rc-primary-dark: #283593;
  --rc-primary-soft: #eef2ff;
  --rc-surface: #ffffff;
  --rc-surface-muted: #f8fafc;
  --rc-surface-hover: #f1f5f9;
  --rc-border: #e2e8f0;
  --rc-border-strong: #cbd5e1;
  --rc-text: #0f172a;
  --rc-text-body: #334155;
  --rc-text-muted: #64748b;
  --rc-emerald: #059669;
  --rc-emerald-soft: #ecfdf5;
  --rc-amber: #d97706;
  --rc-amber-soft: #fffbeb;
  --rc-error: #dc2626;
  --rc-error-soft: #fef2f2;

  max-width: 1280px;
  margin: 0 auto;
  padding: 4px 0 40px;
  font-family:
    "Inter",
    system-ui,
    -apple-system,
    sans-serif;
  color: var(--rc-text-body);
  transition:
    filter 0.2s ease,
    transform 0.2s ease;
}

.rc-page.is-blurred {
  filter: blur(5px) saturate(0.92);
  pointer-events: none;
  user-select: none;
}

/* UTILITIES */
.rc-muted {
  color: var(--rc-text-muted);
}
.rc-text-dark {
  color: var(--rc-text);
}
.rc-text-amber {
  color: var(--rc-amber);
}
.rc-tabular {
  font-variant-numeric: tabular-nums;
}
.rc-nowrap {
  white-space: nowrap;
}
.rc-mono-sm {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  color: var(--rc-text-body);
}
.rc-truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rc-code-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #0f172a;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

/* COMPACT HEADER */
.rc-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  background: var(--rc-surface);
  border: 1px solid var(--rc-border);
  border-radius: 14px;
  padding: 13px 18px;
  margin-bottom: 12px;
}

.rc-header__identity {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.rc-header__copy h1 {
  font-size: 18px;
  font-weight: 800;
  line-height: 1.2;
  color: var(--rc-text);
  margin: 0 0 2px;
}

.rc-header__copy p {
  font-size: 12px;
  color: var(--rc-text-muted);
  margin: 0;
}

.rc-header__controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.rc-scope-switch {
  display: inline-flex;
  background: var(--rc-surface-hover);
  border: 1px solid var(--rc-border);
  border-radius: 10px;
  padding: 3px;
  gap: 3px;
}

.rc-scope-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  color: var(--rc-text-body);
  font-size: 12px;
  font-weight: 600;
  padding: 5px 12px;
  border-radius: 7px;
  cursor: pointer;
  transition: all 0.16s ease;
}

.rc-scope-btn:hover {
  color: var(--rc-text);
}

.rc-scope-btn.is-active {
  background: var(--rc-surface);
  color: var(--rc-primary);
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}

.rc-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.rc-btn-outlined {
  border-radius: 10px !important;
  background: var(--rc-surface) !important;
}

.rc-btn-primary {
  border-radius: 10px !important;
  box-shadow: 0 2px 6px rgba(57, 73, 171, 0.25) !important;
}

/* TABLE CARD */
.rc-table-card {
  background: var(--rc-surface);
  border: 1px solid var(--rc-border);
  border-radius: 16px;
  overflow: hidden;
}

.rc-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 18px 10px;
}

.rc-search-input {
  flex: 1 1 280px;
  max-width: 440px;
}

.rc-toolbar__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.rc-filter-select {
  width: 190px;
}

.rc-reset-btn {
  border-radius: 8px !important;
  height: 40px !important;
}

/* COMPACT INLINE STATS STRIP */
.rc-stats-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 8px 18px 10px;
  border-bottom: 1px solid var(--rc-border);
  background: var(--rc-surface-muted);
}

.rc-stats-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.rc-stat-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--rc-border);
  background: var(--rc-surface);
  color: var(--rc-text-body);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.rc-stat-pill strong {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--rc-text);
}

.rc-stat-pill:hover {
  border-color: var(--rc-border-strong);
}

.rc-stat-pill.is-selected {
  border-color: var(--rc-primary);
  background: var(--rc-primary-soft);
  color: var(--rc-primary-dark);
}

.rc-stat-pill--amber strong {
  color: var(--rc-amber);
}
.rc-stat-pill--emerald strong {
  color: var(--rc-emerald);
}

.rc-stat-pill--slate.is-selected {
  border-color: #475569;
  background: #e2e8f0;
  color: #0f172a;
}

.rc-stat-pill--amber.is-selected {
  border-color: var(--rc-amber);
  background: var(--rc-amber-soft);
  color: #92400e;
}

.rc-stat-pill--emerald.is-selected {
  border-color: var(--rc-emerald);
  background: var(--rc-emerald-soft);
  color: #065f46;
}

.rc-table-meta-inline {
  font-size: 12px;
  color: var(--rc-text-body);
}

/* MAIN DATA TABLE */
.rc-data-table :deep(thead th) {
  background: linear-gradient(180deg, #f8faff 0%, #eef2ff 100%) !important;
  color: #1e293b !important;
  font-size: 11px !important;
  font-weight: 800 !important;
  text-transform: uppercase;
  letter-spacing: 0.55px;
  white-space: nowrap;
  border-bottom: 2px solid #c7d2fe !important;
  border-right: 1px solid #e2e8f0;
  padding-top: 12px !important;
  padding-bottom: 12px !important;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.rc-data-table :deep(thead th:last-child) {
  border-right: 0;
}

.rc-data-table :deep(thead th:hover) {
  background: #e0e7ff !important;
  color: #283593 !important;
}

.rc-data-table :deep(thead th .v-data-table-header__sort-icon) {
  color: #3949ab !important;
  opacity: 0.75;
}

.rc-data-table :deep(tbody td) {
  border-bottom: 1px solid #eef2f6 !important;
  vertical-align: middle;
}

.rc-data-table :deep(tbody tr:nth-child(even) td) {
  background: #fcfdfe;
}

.rc-data-table :deep(tbody tr) {
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.rc-data-table :deep(tbody tr:hover td) {
  background: #f1f5ff !important;
}

/* SHARED GRID TABLE */
.rc-grid-table :deep(thead th) {
  background: linear-gradient(180deg, #f8faff 0%, #eef2ff 100%) !important;
  color: #1e293b !important;
  font-size: 10.5px !important;
  font-weight: 800 !important;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  white-space: nowrap;
  border-bottom: 2px solid #c7d2fe !important;
  border-right: 1px solid #e2e8f0;
  padding: 9px 11px !important;
}

.rc-grid-table :deep(thead th:last-child) {
  border-right: 0;
}

.rc-grid-table :deep(tbody td) {
  border-bottom: 1px solid #e2e8f0 !important;
  border-right: 1px solid #f1f5f9;
  padding: 8px 11px !important;
  vertical-align: middle;
}

.rc-grid-table :deep(tbody td:last-child) {
  border-right: 0;
}

.rc-grid-table :deep(tbody tr:nth-child(even) td) {
  background: #fafbfd;
}

.rc-grid-table :deep(tbody tr:hover td) {
  background: #f5f7ff !important;
}

.rc-doc-cell {
  padding: 8px 0;
  max-width: 280px;
}
.rc-doc-number {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--rc-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.rc-doc-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--rc-text-muted);
}

.rc-sp-badge {
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 5px;
  flex-shrink: 0;
}

.rc-parties-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 0;
}
.rc-party-line {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.rc-avatar-dot {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  font-size: 9px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.rc-avatar-dot--sender {
  background: #e0e7ff;
  color: #3730a3;
}
.rc-avatar-dot--receiver {
  background: #d1fae5;
  color: #065f46;
}

.rc-party-text {
  color: var(--rc-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 190px;
}
.rc-party-role {
  color: var(--rc-text-muted);
  font-weight: 600;
}

.rc-type-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
  white-space: nowrap;
}
.rc-type-pill--handover {
  background: #f0f9ff;
  color: #0369a1;
}

.rc-item-count {
  font-size: 11px;
  color: var(--rc-text-muted);
  margin-top: 2px;
  padding-left: 2px;
}

.rc-amount {
  font-size: 13px;
  font-weight: 700;
  color: var(--rc-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.rc-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}
.rc-status-badge--sm {
  padding: 2px 8px;
  font-size: 11px;
}
.rc-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.rc-status-badge--draft {
  background: #f1f5f9;
  color: #475569;
}
.rc-status-badge--pending_sign,
.rc-status-badge--pending {
  background: #fef3c7;
  color: #b45309;
}
.rc-status-badge--partial {
  background: #ffedd5;
  color: #c2410c;
}
.rc-status-badge--completed,
.rc-status-badge--accepted {
  background: #dcfce7;
  color: #15803d;
}
.rc-status-badge--void,
.rc-status-badge--rejected {
  background: #fee2e2;
  color: #b91c1c;
}
.rc-status-badge--returned {
  background: #fef9c3;
  color: #a16207;
}

.rc-date-cell {
  font-size: 12px;
  color: var(--rc-text-muted);
  white-space: nowrap;
}
.rc-row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
}

/* EMPTY STATE */
.rc-empty-state {
  padding: 44px 20px;
  text-align: center;
}
.rc-empty-state__icon {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 12px;
}
.rc-empty-state h3 {
  font-size: 15px;
  font-weight: 700;
  color: var(--rc-text);
  margin: 0 0 4px;
}
.rc-empty-state p {
  font-size: 12.5px;
  color: var(--rc-text-muted);
  margin: 0 0 16px;
}

/* MODALS */
.rc-modal-card {
  border-radius: 18px !important;
  overflow: hidden;
}
.rc-modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 20px;
  background: var(--rc-surface-muted);
  border-bottom: 1px solid var(--rc-border);
}
.rc-modal-head h3 {
  font-size: 16px;
  font-weight: 800;
  color: var(--rc-text);
  margin: 0;
}
.rc-modal-head p {
  font-size: 12px;
  color: var(--rc-text-muted);
  margin: 2px 0 0;
}

.rc-modal-icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.rc-modal-icon--indigo {
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
}
.rc-modal-icon--error {
  background: var(--rc-error-soft);
  color: var(--rc-error);
}

.rc-field-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: var(--rc-text-body);
  margin-bottom: 6px;
}

.rc-location-readonly {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #c7d2fe;
  background: #f5f7ff;
}
.rc-location-readonly.is-warning {
  border-color: #fde68a;
  background: #fffbeb;
}
.rc-location-readonly__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}
.rc-location-readonly__body strong {
  color: var(--rc-text);
  font-size: 13px;
}
.rc-location-readonly__body span {
  color: var(--rc-text-muted);
}

.rc-type-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.rc-type-card {
  text-align: left;
  border: 1.5px solid var(--rc-border);
  border-radius: 12px;
  padding: 12px 14px;
  background: var(--rc-surface);
  cursor: pointer;
  transition: all 0.16s ease;
}
.rc-type-card:hover {
  border-color: var(--rc-border-strong);
  background: var(--rc-surface-muted);
}
.rc-type-card.is-active {
  border-color: var(--rc-primary);
  background: #f5f7ff;
  box-shadow: 0 0 0 3px rgba(57, 73, 171, 0.1);
}
.rc-type-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.rc-type-card__icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.rc-type-card__title {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--rc-text);
  margin-bottom: 2px;
}
.rc-type-card__desc {
  font-size: 11.5px;
  color: var(--rc-text-muted);
  line-height: 1.35;
}

.rc-modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 14px;
  margin-top: 6px;
  border-top: 1px solid #f1f5f9;
}

/* DETAIL MODAL */
.rc-detail-card {
  border-radius: 18px !important;
  display: flex;
  flex-direction: column;
  max-height: 92vh;
  overflow: hidden;
}

.rc-detail-header {
  flex-shrink: 0;
  background: var(--rc-surface);
  border-bottom: 1px solid var(--rc-border);
  padding: 16px 22px 0;
  z-index: 3;
}

.rc-detail-header__top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
  flex-wrap: wrap;
}
.rc-detail-title-wrap {
  min-width: 0;
  flex: 1 1 360px;
}
.rc-detail-eyebrow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.rc-copy-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--rc-border);
  background: var(--rc-surface-muted);
  color: var(--rc-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 7px;
  cursor: pointer;
  transition: all 0.14s ease;
}
.rc-copy-chip:hover {
  border-color: var(--rc-primary);
  color: var(--rc-primary);
  background: var(--rc-primary-soft);
}

.rc-detail-meta-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  font-size: 12.5px;
  color: var(--rc-text-body);
}
.rc-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rc-detail-header__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.rc-progress-strip {
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--rc-surface-muted);
  border: 1px solid var(--rc-border);
  border-radius: 10px;
}
.rc-progress-bar {
  height: 7px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
  display: flex;
}
.rc-progress-seg {
  height: 100%;
  transition: width 0.25s ease;
}
.rc-progress-seg--accepted {
  background: #16a34a;
}
.rc-progress-seg--returned {
  background: #eab308;
}
.rc-progress-seg--rejected {
  background: #dc2626;
}

.rc-progress-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 7px;
  font-size: 11.5px;
  color: var(--rc-text-body);
}
.rc-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 4px;
  vertical-align: middle;
}
.rc-dot--accepted {
  background: #16a34a;
}
.rc-dot--returned {
  background: #eab308;
}
.rc-dot--rejected {
  background: #dc2626;
}
.rc-dot--pending {
  background: #cbd5e1;
}
.rc-progress-pct {
  margin-left: auto;
  font-weight: 700;
  color: var(--rc-primary);
}

.rc-detail-tabs {
  display: flex;
  gap: 4px;
  margin-top: 12px;
}
.rc-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  padding: 9px 14px;
  font-size: 13px;
  font-weight: 600;
  color: var(--rc-text-muted);
  border-bottom: 2px solid transparent;
  cursor: pointer;
  transition: all 0.14s ease;
}
.rc-tab-btn:hover {
  color: var(--rc-text);
}
.rc-tab-btn.is-active {
  color: var(--rc-primary);
  border-bottom-color: var(--rc-primary);
}
.rc-tab-count {
  font-size: 11px;
  font-weight: 700;
  background: var(--rc-surface-hover);
  color: var(--rc-text-body);
  padding: 1px 7px;
  border-radius: 999px;
}
.rc-tab-btn.is-active .rc-tab-count {
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
}

.rc-detail-body {
  flex: 1 1 auto;
  overflow-y: auto;
  min-height: 0;
  padding: 18px 22px;
}

.rc-subpanel {
  background: var(--rc-surface-muted);
  border: 1px solid var(--rc-border);
  border-radius: 14px;
  padding: 16px;
}
.rc-subpanel__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.rc-subpanel__head h4 {
  display: flex;
  align-items: center;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--rc-text);
  margin: 0;
}
.rc-subpanel__head p {
  font-size: 11.5px;
  color: var(--rc-text-muted);
  margin: 2px 0 0;
}

.rc-queue-badge {
  background: var(--rc-primary-soft);
  color: var(--rc-primary);
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
}
.rc-preview-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.rc-preview-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  color: var(--rc-text-body);
}
.rc-inner-table-wrap {
  border: 1px solid var(--rc-border-strong);
  border-radius: 10px;
  overflow: hidden;
  background: var(--rc-surface);
}
.rc-preview-more {
  padding: 6px 12px;
  font-size: 11.5px;
  color: var(--rc-text-muted);
  background: var(--rc-surface-muted);
  border-top: 1px solid var(--rc-border);
  text-align: center;
}

.rc-detail-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.rc-detail-table-wrap {
  max-height: 44vh;
  overflow: auto;
  border: 1px solid var(--rc-border-strong);
  border-radius: 12px;
  background: var(--rc-surface);
}
.rc-row-match td {
  background: var(--rc-primary-soft) !important;
}

.rc-note-box {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  background: #f5f7ff;
  border: 1px solid #e0e7ff;
  border-radius: 12px;
}
.rc-note-box__label {
  display: block;
  font-size: 11px;
  font-weight: 700;
  color: var(--rc-primary);
  text-transform: uppercase;
  letter-spacing: 0.4px;
}
.rc-note-box p {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--rc-text);
}

.rc-cert-card {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 20px;
  padding: 16px 20px;
  background: linear-gradient(135deg, #f8fafc 0%, #f0fdf4 100%);
  border: 1px solid #bbf7d0;
  border-radius: 14px;
}
.rc-cert-card__info {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rc-cert-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
  background: #dcfce7;
  color: #15803d;
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
}
.rc-cert-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--rc-text-muted);
}
.rc-cert-row strong {
  color: var(--rc-text);
}
.rc-cert-card__sig {
  text-align: center;
  min-width: 190px;
}
.rc-cert-card__sig img {
  height: 70px;
  max-width: 240px;
  object-fit: contain;
  display: block;
  margin: 0 auto 4px;
}
.rc-cert-card__line {
  height: 1px;
  background: #334155;
  margin-bottom: 5px;
}
.rc-cert-card__role {
  font-size: 11px;
  color: var(--rc-text-muted);
}
.rc-cert-card__name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--rc-text);
}

/* COLORFUL GIT DOT PROGRESS */
.rc-git-dots {
  --dot-color: #64748b;
  --dot-soft: #f8fafc;
  --dot-border: #e2e8f0;
  display: flex;
  flex-direction: column;
  padding: 4px 0;
}

.rc-git-dots__row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  align-items: stretch;
  gap: 12px;
}

.rc-git-dots__row.is-slate {
  --dot-color: #64748b;
  --dot-soft: #f8fafc;
  --dot-border: #cbd5e1;
}
.rc-git-dots__row.is-indigo {
  --dot-color: #3b82f6;
  --dot-soft: #eff6ff;
  --dot-border: #bfdbfe;
}
.rc-git-dots__row.is-amber {
  --dot-color: #f59e0b;
  --dot-soft: #fffbeb;
  --dot-border: #fde68a;
}
.rc-git-dots__row.is-emerald {
  --dot-color: #10b981;
  --dot-soft: #ecfdf5;
  --dot-border: #a7f3d0;
}
.rc-git-dots__row.is-error {
  --dot-color: #ef4444;
  --dot-soft: #fef2f2;
  --dot-border: #fecaca;
}

.rc-git-dots__track {
  position: relative;
  display: flex;
  justify-content: center;
  padding-top: 17px;
}

.rc-git-dots__track::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 3px;
  transform: translateX(-50%);
  border-radius: 999px;
  background: linear-gradient(180deg, #3b82f6 0%, #8b5cf6 55%, #10b981 100%);
  opacity: 0.35;
}

.rc-git-dots__row.is-head .rc-git-dots__track::before {
  top: 17px;
}
.rc-git-dots__row.is-last .rc-git-dots__track::before {
  bottom: auto;
  height: 17px;
}

.rc-git-dots__node {
  position: relative;
  z-index: 2;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--dot-color);
  box-shadow: 0 0 0 4px #ffffff, 0 0 0 6px var(--dot-border);
  flex-shrink: 0;
}

.rc-git-dots__row.is-head .rc-git-dots__node {
  width: 15px;
  height: 15px;
  box-shadow: 0 0 0 4px #ffffff, 0 0 0 8px color-mix(in srgb, var(--dot-color) 32%, transparent);
}

.rc-git-dots__body {
  margin-bottom: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--dot-soft);
  border: 1px solid var(--dot-border);
  border-left: 4px solid var(--dot-color);
}

.rc-git-dots__row.is-last .rc-git-dots__body {
  margin-bottom: 0;
}

.rc-git-dots__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.rc-git-dots__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--rc-text);
}

.rc-git-dots__time {
  font-size: 11.5px;
  color: var(--rc-text-muted);
}

.rc-git-dots__meta {
  margin-top: 2px;
  font-size: 12px;
  color: var(--rc-text-muted);
}

.rc-git-dots__meta strong {
  color: var(--rc-text);
}

/* STICKY SIGN FOOTER */
.rc-sign-footer {
  flex-shrink: 0;
  border-top: 1px solid var(--rc-border);
  background: var(--rc-surface-muted);
  padding: 14px 22px;
  z-index: 3;
}
.rc-sign-footer__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.rc-sign-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--rc-text);
  margin-right: 8px;
}
.rc-reused-sig-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: #15803d;
  background: #dcfce7;
  padding: 2px 8px;
  border-radius: 999px;
}
.rc-sign-footer__grid {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 14px;
}
.rc-canvas-wrap {
  position: relative;
  width: 340px;
  max-width: 100%;
  height: 102px;
  flex-shrink: 0;
}
.rc-sig-canvas {
  width: 100%;
  height: 100%;
  background: var(--rc-surface);
  border: 1.5px dashed #94a3b8;
  border-radius: 12px;
  cursor: crosshair;
  touch-action: none;
  display: block;
}
.rc-sig-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  color: #94a3b8;
  pointer-events: none;
}
.rc-sig-clear-btn {
  position: absolute;
  top: 6px;
  right: 6px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 2px 7px;
  cursor: pointer;
}
.rc-sig-clear-btn:hover {
  background: #e2e8f0;
  color: var(--rc-text);
}
.rc-sign-controls {
  flex: 1 1 260px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.rc-sign-btns {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.rc-info-footer {
  flex-shrink: 0;
  border-top: 1px solid var(--rc-border);
  background: var(--rc-surface);
  padding: 12px 22px;
}

.rc-void-title {
  font-size: 16px;
  font-weight: 800;
  color: var(--rc-text);
  margin: 0 0 2px;
}
.rc-void-desc {
  font-size: 12.5px;
  color: var(--rc-text-muted);
  margin: 0;
}

/* ANIMATION */
.rc-anim {
  opacity: 0;
  transform: translateY(8px);
  animation: rcSlideUp 0.28s ease forwards;
}
.rc-delay-1 {
  animation-delay: 0.05s;
}
@keyframes rcSlideUp {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* RESPONSIVE */
@media (max-width: 960px) {
  .rc-header {
    flex-direction: column;
    align-items: flex-start;
  }
  .rc-header__controls {
    width: 100%;
    justify-content: flex-start;
  }
  .rc-filter-select {
    width: 160px;
  }
}

@media (max-width: 600px) {
  .rc-header {
    padding: 14px;
  }
  .rc-header__copy h1 {
    font-size: 17px;
  }
  .rc-type-cards {
    grid-template-columns: 1fr;
  }
  .rc-toolbar__filters {
    width: 100%;
  }
  .rc-filter-select {
    flex: 1 1 130px;
    width: auto;
  }
  .rc-hide-xs {
    display: none;
  }
  .rc-canvas-wrap {
    width: 100%;
  }
  .rc-sign-btns {
    justify-content: stretch;
  }
  .rc-sign-btns :deep(.v-btn) {
    flex: 1 1 auto;
  }
}
</style>

<style>
.v-overlay-container .v-overlay--active .v-overlay__scrim {
  backdrop-filter: blur(6px) saturate(110%) !important;
  -webkit-backdrop-filter: blur(6px) saturate(110%) !important;
  background: rgba(15, 23, 42, 0.35) !important;
}
</style>