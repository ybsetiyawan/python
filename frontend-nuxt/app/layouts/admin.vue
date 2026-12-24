<template>
  <v-app class="workspace-layout" :class="{ 'slide-out-right': isLoggingOut }">
    <!-- NAVIGATION DRAWER: LIGHT & CLEAN -->
    <v-navigation-drawer
      v-model="drawer"
      :rail="isRail"
      :rail-width="76"
      :width="276"
      elevation="0"
      class="sidebar-clean border-e-sm"
    >
      <!-- KARTU PROFIL USER DI SIDEBAR -->
      <div class="px-3 pt-4 pb-2">
        <div
          class="user-profile-box d-flex align-center"
          :class="isRail ? 'is-rail' : 'pa-3'"
        >
          <v-badge dot location="bottom end" color="success" offset-x="2" offset-y="2">
            <v-avatar color="indigo-darken-2" size="38" class="elevation-1">
              <span class="text-white font-weight-bold text-subtitle-2">{{ userInitials }}</span>
            </v-avatar>
          </v-badge>

          <div v-if="!isRail" class="ml-3 d-flex flex-column" style="min-width: 0">
            <span class="text-slate-400 font-weight-medium" style="font-size: 10px; line-height: 1">
              Logged in as,
            </span>
            <div class="text-slate-900 font-weight-bold text-truncate mt-1" style="font-size: 12px; line-height: 1.2">
              <span class="text-uppercase">{{ userName }}</span>
            </div>
          </div>
        </div>
      </div>

      <v-divider class="mx-4 my-2 border-slate-200" />

      <!-- NAVIGATION MENU -->
      <v-list nav density="comfortable" class="px-2.5 custom-menu-list" :class="{ 'is-rail-list': isRail }">
        <v-list-subheader
          v-if="!isRail"
          class="text-uppercase font-weight-bold text-caption text-slate-400 px-3 mb-1"
          style="font-size: 10px; letter-spacing: 0.8px;"
        >
          Menu Navigasi
        </v-list-subheader>

        <div v-if="menuLoading" class="px-4 py-6 text-center text-slate-400 text-caption">
          {{ isRail ? '•••' : 'Memuat menu...' }}
        </div>

        <template v-else>
          <v-list-item
            v-for="menu in menus"
            :key="menu.id || menu.path"
            :to="isActionMenu(menu) ? undefined : menu.path"
            color="indigo-darken-2"
            rounded="xl"
            class="mb-1.5 menu-item-custom"
            :class="{ 'is-rail-item': isRail }"
            :title="isRail ? undefined : menu.name"
            @click="handleMenuClick(menu)"
          >
            <template #prepend>
              <div class="icon-badge-anchor" :class="{ 'is-rail': isRail }">
                <v-icon :icon="formatIcon(menu.icon)" size="20" class="text-indigo-darken-2" />
                <span
                  v-if="canChats && isChatMenu(menu) && totalUnread > 0 && isRail"
                  class="rail-unread-badge"
                >
                  {{ totalUnread > 9 ? '9+' : totalUnread }}
                </span>
              </div>
            </template>

            <template v-if="canChats && isChatMenu(menu) && totalUnread > 0 && !isRail" #append>
              <span class="menu-unread-pill">
                {{ totalUnread > 99 ? '99+' : totalUnread }}
              </span>
            </template>
          </v-list-item>
        </template>
      </v-list>

      <!-- DRAWER FOOTER / COPYRIGHT -->
      <template #append>
        <div class="pa-3 text-center border-t-sm border-slate-100">
          <p class="text-slate-400 font-weight-medium m-0" style="font-size: 11px;">
            {{ isRail ? 'EDPSBY' : 'Copyright © @Ybs - EDPSBY 2026' }}
          </p>
        </div>
      </template>
    </v-navigation-drawer>

    <!-- APP BAR: MODERN BREADCRUMB STYLE -->
    <v-app-bar elevation="0" class="border-b-sm bg-white px-5 appbar-clean" height="68">
      <v-app-bar-nav-icon @click="drawer = !drawer" class="d-md-none text-slate-700 mr-2" />

      <!-- Tombol minimalis / perlebar sidebar -->
      <button
        type="button"
        class="rail-toggle-btn d-none d-md-inline-flex mr-3"
        :title="isRail ? 'Perlebar sidebar' : 'Minimalis sidebar'"
        @click="toggleRail"
      >
        <v-icon :icon="isRail ? 'mdi-dock-left' : 'mdi-backburger'" size="18" />
      </button>

      <!-- Breadcrumb -->
      <div class="d-flex align-center breadcrumb-container">
        <span class="breadcrumb-root">EDPSBY Workspace</span>
        <v-icon size="14" class="text-slate-400 mx-2">mdi-chevron-right</v-icon>
        <div class="breadcrumb-current">
          <v-icon size="12" class="mr-2 text-indigo-darken-2">mdi-circle</v-icon>
          <span>{{ currentMenuTitle }}</span>
        </div>
      </div>

      <v-spacer />

      <!-- KOTAK PENCARIAN CEPAT -->
      <div class="quick-search-container d-none d-md-flex align-center mr-3">
        <v-menu v-model="showSearchResults" :close-on-content-click="false" location="bottom end" offset="8">
          <template #activator="{ props }">
            <div class="search-input-wrapper" v-bind="props">
              <v-icon size="16" class="search-icon">mdi-magnify</v-icon>
              <input
                type="text"
                v-model="globalSearchQuery"
                placeholder="Cari judul atau ID dokumen..."
                class="global-search-input"
              />
              <span v-if="globalSearchQuery" @click="clearSearch" class="clear-search-btn">&times;</span>
            </div>
          </template>

          <v-card class="elevation-6 rounded-xl pa-2" width="340">
            <div v-if="searchResults.length > 0">
              <div
                v-for="item in searchResults"
                :key="item.id"
                class="search-result-row pa-2.5 mb-2 rounded-lg"
                @click="selectSearchResult(item)"
                style="cursor: pointer; background: #ffffff; border: 1px solid #e0e0e0; transition: all 0.2s;"
              >
                <div class="d-flex flex-column">
                  <div class="d-flex align-center justify-space-between mb-1">
                    <v-chip
                      size="x-small"
                      :color="item.type === 'spreadsheet' ? 'success' : 'primary'"
                      variant="flat"
                      class="font-weight-bold text-white px-2"
                    >
                      {{ item.type === 'spreadsheet' ? '📊 Spreadsheet' : '📝 Formulir' }}
                    </v-chip>

                    <span v-if="item.created_by" class="text-caption text-grey-darken-2 font-weight-medium">
                      👤 {{ item.created_by }}
                    </span>
                  </div>

                  <span class="font-weight-bold text-body-2 text-grey-darken-4 mt-1">{{ item.title }}</span>

                  <div
                    class="text-caption font-monospace mt-2 px-2 py-0.5 rounded text-primary-darken-2 bg-primary-lighten-5"
                    style="font-size: 10px; width: fit-content; border: 1px dashed rgba(var(--v-theme-primary), 0.3);"
                  >
                    ID: {{ item.id }}
                  </div>
                </div>
              </div>
            </div>
            <div v-else class="text-center py-3 text-slate-400 text-caption">
              Tidak ada dokumen ditemukan
            </div>
          </v-card>
        </v-menu>
      </div>

      <!-- KONTROL SUARA NOTIFIKASI CHAT -->
      <div v-if="canChats" class="d-flex align-center mr-3" style="gap: 6px;">
        <button
          type="button"
          class="sound-btn"
          :class="{ 'is-muted': !soundEnabled }"
          :title="soundEnabled ? 'Suara notifikasi aktif (klik untuk mute)' : 'Suara notifikasi mute'"
          @click="toggleSound"
        >
          <v-icon :icon="soundEnabled ? 'mdi-volume-high' : 'mdi-volume-off'" size="18" />
        </button>
        <button
          type="button"
          class="sound-btn subtle"
          title="Tes suara notifikasi"
          @click="playNotificationSound(true)"
        >
          <v-icon icon="mdi-play-circle-outline" size="18" />
        </button>
      </div>

      <!-- USER INFO RIGHT -->
      <div class="d-flex align-center">
        <v-avatar size="38" color="indigo-lighten-5" class="mr-3 border-indigo-subtle">
          <span class="text-indigo-darken-2 font-weight-bold text-subtitle-2">{{ userInitials }}</span>
        </v-avatar>

        <div class="overflow-hidden d-none d-sm-block">
          <div class="text-subtitle-2 font-weight-bold text-truncate text-slate-900" style="font-size: 13px !important;">
            {{ userName }}
          </div>
          <v-tooltip text="Keluar dari sistem" location="bottom">
            <template #activator="{ props }">
              <div
                v-bind="props"
                class="text-caption text-rose-600 font-weight-semibold cursor-pointer d-flex align-center logout-trigger"
                @click="logout"
                style="font-size: 11px !important;"
              >
                <v-icon size="12" class="mr-1">mdi-logout</v-icon>
                Keluar
              </div>
            </template>
          </v-tooltip>
        </div>
      </div>
    </v-app-bar>

    <!-- MAIN CONTENT CONTAINER -->
    <v-main class="main-background">
      <v-container fluid class="pa-6" style="min-width: 0;">
        <v-fade-transition mode="out-in">
          <div style="min-width: 0;">
            <NuxtPage />
          </div>
        </v-fade-transition>
      </v-container>
    </v-main>

    <!-- SNACKBAR NOTIFICATION -->
    <v-snackbar v-model="snackbar.show" :color="snackbar.color" location="top right" timeout="3000" rounded="pill">
      {{ snackbar.text }}
      <template #actions>
        <v-btn variant="text" @click="snackbar.show = false">Tutup</v-btn>
      </template>
    </v-snackbar>

    <!-- EXPORT PASSWORD DIALOG -->
    <v-dialog v-model="showExportDialog" max-width="400">
      <v-card class="rounded-2xl pa-4 elevation-6">
        <v-card-title class="font-weight-bold text-slate-900 text-h6 px-4 pt-4">
          Password Ekspor Data
        </v-card-title>

        <v-card-text class="px-4 pt-2 pb-0">
          <v-text-field
            v-model="exportPassword"
            label="Masukkan Password"
            type="password"
            variant="outlined"
            density="comfortable"
            color="indigo-darken-2"
            class="rounded-xl"
            autofocus
          />
        </v-card-text>

        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-slate-600 text-none" @click="showExportDialog = false">
            Batal
          </v-btn>
          <v-btn
            color="indigo-darken-2"
            class="text-none rounded-xl px-5"
            :loading="exportLoading"
            @click="exportExcel"
          >
            Download
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-app>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import { useDisplay } from "vuetify";
import { io, type Socket } from "socket.io-client";
import { useRouter, useRoute, useNuxtApp, useRuntimeConfig } from "#imports";
import { useAuth } from "~~/app/composables/useAuth";
import { useChatUnread } from "~~/app/composables/useChatUnread";

const showExportDialog = ref(false);
const exportPassword = ref("");
const exportLoading = ref(false);

const router = useRouter();
const route = useRoute();
const nuxtApp = useNuxtApp();
const config = useRuntimeConfig();
const { mdAndUp } = useDisplay();
const isDesktop = computed(() => mdAndUp.value);

const { logout: authLogout } = useAuth();
const {
  totalUnread,
  soundEnabled,
  setSoundEnabled,
  loadSoundPref,
  unlockAudio,
  requestNotificationPermission,
  playNotificationSound,
  notifyIncomingMessage,
  refreshUnread
} = useChatUnread();

const drawer = ref(true);
const rail = ref(false);
const isRail = computed(() => isDesktop.value && rail.value);

const userName = ref("Guest");
const userId = ref<string | null>(null);
const canChats = ref(false);
const isLoggingOut = ref(false);

const menus = ref<any[]>([]);
const menuLoading = ref(true);
const globalSearchQuery = ref("");
const searchResults = ref<any[]>([]);
const showSearchResults = ref(false);

let chatBadgeSocket: Socket | null = null;
let unreadRefreshTimer: ReturnType<typeof setTimeout> | null = null;

const snackbar = ref({
  show: false,
  text: "",
  color: "success",
});

const scheduleUnreadRefresh = () => {
  if (unreadRefreshTimer) clearTimeout(unreadRefreshTimer);
  unreadRefreshTimer = setTimeout(() => {
    refreshUnread();
  }, 200);
};

const toggleRail = () => {
  rail.value = !rail.value;
  try {
    localStorage.setItem("edpsby_sidebar_rail", rail.value ? "1" : "0");
  } catch {}
};

const toggleSound = () => {
  const next = !soundEnabled.value;
  setSoundEnabled(next);
  if (next) {
    unlockAudio();
    requestNotificationPermission();
    playNotificationSound(true);
    notify("Suara notifikasi chat aktif", "info");
  } else {
    notify("Suara notifikasi chat dimatikan", "warning");
  }
};

const isChatMenu = (menu: any) => String(menu?.path || "").startsWith("/admin/chat");

watch(
  () => route.query.error,
  (errorVal) => {
    if (errorVal === "unauthorized") {
      notify("Akses ditolak! Anda tidak memiliki izin untuk membuka halaman tersebut.", "error");
      router.replace({ query: {} });
    }
  },
  { immediate: true }
);

watch(globalSearchQuery, async (newQuery) => {
  if (!newQuery || !newQuery.trim()) {
    searchResults.value = [];
    showSearchResults.value = false;
    return;
  }

  try {
    const api = (nuxtApp as any)?.$api;
    if (typeof api !== "function") return;
    const res: any = await api(`/workspace/search?q=${encodeURIComponent(newQuery.trim())}`).catch(() => null);

    const rawData = res?.data || res?.results || res || [];
    const list = Array.isArray(rawData) ? rawData : (rawData.data || []);

    searchResults.value = Array.isArray(list) ? list : [];
    showSearchResults.value = true;
  } catch (err) {
    console.error("Pencarian gagal:", err);
    searchResults.value = [];
    showSearchResults.value = false;
  }
});

function notify(message: string, color: string = "success") {
  snackbar.value.text = message;
  snackbar.value.color = color;
  snackbar.value.show = true;
}

function formatIcon(iconStr: string) {
  if (!iconStr) return "mdi-view-dashboard";
  return iconStr.replace(":", "-");
}

const currentMenuTitle = computed(() => {
  const activeMenu = menus.value.find(m => m.path === route.path);
  return activeMenu ? activeMenu.name : "Dashboard Panel";
});

const fetchSidebarMenus = async () => {
  try {
    const api = (nuxtApp as any)?.$api;
    if (typeof api !== "function") return;
    const res: any = await api("/auth/menus", { method: "GET" });
    const menuList = res?.data || res;

    if (Array.isArray(menuList)) {
      menus.value = menuList;
    }
  } catch (err: any) {
    console.error("Gagal memuat menu sidebar:", err);
  } finally {
    menuLoading.value = false;
  }
};

function isActionMenu(menu: any) {
  const path = menu.path || "";
  const name = (menu.name || "").toLowerCase();

  return (
    path.includes("/export") ||
    name.includes("ekspor") ||
    name.includes("export") ||
    path.includes("/bentopdf") ||
    name.includes("pdf") ||
    name.includes("bentopdf")
  );
}

function handleMenuClick(menu: any) {
  const path = menu.path || "";
  const name = (menu.name || "").toLowerCase();

  if (path.includes("/export") || name.includes("ekspor") || name.includes("export")) {
    showExportDialog.value = true;
    return;
  }

  if (path && route.path !== path) {
    router.push(path);
  }
}

const resolveSocketTarget = () => {
  const explicitSocketUrl = String((config.public as any)?.socketUrl || "").trim();
  if (/^https?:\/\//i.test(explicitSocketUrl)) {
    return explicitSocketUrl.replace(/\/+$/, "");
  }

  const apiBaseRaw = String((config.public as any)?.apiBase || "").trim();
  if (/^https?:\/\//i.test(apiBaseRaw)) {
    return apiBaseRaw.replace(/\/api\/?$/, "");
  }

  if (typeof window !== "undefined" && window.location) {
    return `${window.location.protocol}//${window.location.hostname}:8090`;
  }

  return "http://127.0.0.1:8090";
};

const initChatBadgeSocket = () => {
  if (!import.meta.client || !userId.value || !canChats.value) return;

  if (chatBadgeSocket) {
    chatBadgeSocket.removeAllListeners();
    chatBadgeSocket.disconnect();
    chatBadgeSocket = null;
  }

  const target = resolveSocketTarget();
  const token =
    localStorage.getItem("auth_token") ||
    localStorage.getItem("access_token") ||
    localStorage.getItem("token") ||
    "";

  chatBadgeSocket = io(target, {
    path: "/socket.io/",
    auth: token ? { token } : undefined,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000
  });

  chatBadgeSocket.on("connect", () => {
    chatBadgeSocket?.emit("auth:identify", { user_id: userId.value });
    chatBadgeSocket?.emit("chat:join_rooms");
  });

  chatBadgeSocket.on("connect_error", (err) => {
    console.warn("[layout-socket] connect_error:", err?.message || err);
  });

  chatBadgeSocket.on("message:new", (msg: any) => {
    const fromOther = String(msg?.sender_id) !== String(userId.value);
    if (!fromOther) return;

    const notInChat = !route.path.startsWith("/admin/chat");
    const sender = msg?.sender_name || msg?.sender_email || "Pesan baru";
    const bodyText = msg?.body || (msg?.attachment_name ? `[Gambar] ${msg.attachment_name}` : "Mengirim pesan");

    if (notInChat) {
      totalUnread.value += 1;
      notify(`Pesan baru dari ${sender}`, "info");
      notifyIncomingMessage({
        title: `EDPSBY Chat · ${sender}`,
        body: bodyText,
        forceSound: true,
        onClick: () => router.push("/admin/chat")
      });
      scheduleUnreadRefresh();
    } else if (document.hidden) {
      notifyIncomingMessage({
        title: `EDPSBY Chat · ${sender}`,
        body: bodyText,
        onClick: () => router.push("/admin/chat")
      });
    }
  });

  chatBadgeSocket.on("mention:new", (payload: any) => {
    if (!payload?.room_id || String(payload.sender_id) === String(userId.value)) return;
    const notInChat = !route.path.startsWith("/admin/chat");
    const sender = payload?.sender_name || "Seseorang";
    const targetLabel = payload?.mention_all ? "@all" : "Anda";

    if (notInChat || document.hidden) {
      notify(`${sender} men-tag ${targetLabel} di chat`, "warning");
      notifyIncomingMessage({
        title: `Mention di EDPSBY Chat`,
        body: `${sender} men-tag ${targetLabel}`,
        forceSound: true,
        onClick: () => router.push("/admin/chat")
      });
      scheduleUnreadRefresh();
    }
  });

  chatBadgeSocket.on("room:created", () => {
    chatBadgeSocket?.emit("chat:join_rooms");
    scheduleUnreadRefresh();
  });

  chatBadgeSocket.on("room:members_updated", () => {
    scheduleUnreadRefresh();
  });

  chatBadgeSocket.on("room:read", ({ user_id }: any) => {
    if (String(user_id) === String(userId.value)) {
      scheduleUnreadRefresh();
    }
  });
};

const handleMenuUpdate = () => {
  fetchSidebarMenus();
};

const handleFirstInteraction = () => {
  unlockAudio();
  requestNotificationPermission();
};

onMounted(async () => {
  loadSoundPref();
  window.addEventListener("pointerdown", handleFirstInteraction, { passive: true, once: true });
  window.addEventListener("keydown", handleFirstInteraction, { passive: true, once: true });

  try {
    const savedRail = localStorage.getItem("edpsby_sidebar_rail");
    if (savedRail === "1") rail.value = true;
  } catch {}

  const userData = localStorage.getItem("user_data");
  if (userData) {
    try {
      const parsed = JSON.parse(userData);
      const u = parsed?.user || parsed;
      userName.value = u?.name || "User";
      const uid = u?.id ?? u?.user_id ?? u?.userId ?? null;
      userId.value = uid != null ? String(uid) : null;
      canChats.value = Boolean(u?.can_chats);
    } catch {
      console.error("Gagal parsing user data dari localStorage");
    }
  }

  // Fallback cek /chat/me bila user_data lama belum punya can_chats
  const api = (nuxtApp as any)?.$api;
  if (userId.value && !canChats.value && typeof api === "function") {
    try {
      const meRes: any = await api("/chat/me", { method: "GET" }).catch(() => null);
      if (meRes?.data?.can_chats) canChats.value = true;
    } catch {}
  }

  await fetchSidebarMenus();
  if (canChats.value) {
    await refreshUnread();
    initChatBadgeSocket();
  }
  window.addEventListener("menu-access-updated", handleMenuUpdate);
});

onUnmounted(() => {
  if (unreadRefreshTimer) clearTimeout(unreadRefreshTimer);
  window.removeEventListener("pointerdown", handleFirstInteraction);
  window.removeEventListener("keydown", handleFirstInteraction);
  window.removeEventListener("menu-access-updated", handleMenuUpdate);
  chatBadgeSocket?.removeAllListeners();
  chatBadgeSocket?.disconnect();
  chatBadgeSocket = null;
});

const userInitials = computed(() => {
  if (!userName.value || userName.value === "Guest") return "G";
  const parts = userName.value.split(/[.\s]/).filter(Boolean);
  if (parts.length > 1) {
    const a = parts[0]?.[0] ?? "";
    const b = parts[1]?.[0] ?? "";
    const initials = (a + b).toUpperCase();
    return initials || "G";
  }
  const fallback = (userName.value.substring(0, 2) ?? "").toUpperCase();
  return fallback || "G";
});

function logout() {
  isLoggingOut.value = true;
  setTimeout(() => {
    authLogout();
  }, 500);
}

async function exportExcel() {
  if (!exportPassword.value) {
    notify("Password tidak boleh kosong", "error");
    return;
  }

  exportLoading.value = true;

  try {
    const api = (nuxtApp as any)?.$api;
    const blob: Blob = await api(
      `/ocr/export?password=${encodeURIComponent(exportPassword.value)}`,
      { method: "GET", responseType: "blob" },
    );

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ktp_export_${new Date().getTime()}.xlsx`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);

    notify("Data berhasil diekspor", "success");
    showExportDialog.value = false;
    exportPassword.value = "";
  } catch (err: any) {
    if (err.status === 403) {
      notify("Password export tidak valid", "error");
    } else if (err.status !== 401) {
      notify("Gagal mengunduh file Excel", "error");
    }
  } finally {
    exportLoading.value = false;
  }
}

const selectSearchResult = (item: any) => {
  showSearchResults.value = false;
  globalSearchQuery.value = "";
  const targetPath = item.type === "spreadsheet" ? `/admin/spreadsheets/${item.id}` : `/admin/forms/${item.id}`;
  router.push(targetPath);
};

const clearSearch = () => {
  globalSearchQuery.value = "";
  searchResults.value = [];
  showSearchResults.value = false;
};
</script>

<style scoped>
.workspace-layout {
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  background-color: #f8fafc;
  transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.5s ease;
}

.slide-out-right {
  transform: translateX(100%);
  opacity: 0;
}

.sidebar-clean {
  background-color: #ffffff !important;
  border-right: 1px solid #e2e8f0;
  transition: width 0.2s ease;
}

.user-profile-box {
  background-color: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 14px;
}

.user-profile-box.is-rail {
  width: 50px;
  height: 50px;
  padding: 0;
  margin: 0 auto;
  justify-content: center;
}

.appbar-clean {
  border-bottom: 1px solid #e2e8f0;
}

.main-background {
  background-color: #f8fafc;
}

.custom-menu-list.is-rail-list {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-inline: 0 !important;
}

.menu-item-custom {
  font-weight: 500;
  color: #334155;
  transition: all 0.18s ease;
}

.menu-item-custom:hover {
  background-color: #f1f5f9;
}

.menu-item-custom.is-rail-item {
  width: 48px !important;
  min-width: 48px !important;
  max-width: 48px !important;
  height: 48px !important;
  min-height: 48px !important;
  padding: 0 !important;
  margin-inline: auto !important;
  display: grid !important;
  grid-template-columns: 0 1fr 0 !important;
  place-items: center !important;
}

.menu-item-custom.is-rail-item :deep(.v-list-item__prepend) {
  grid-column: 2;
  margin: 0 !important;
  padding: 0 !important;
}

.menu-item-custom.is-rail-item :deep(.v-list-item__append),
.menu-item-custom.is-rail-item :deep(.v-list-item__content) {
  display: none !important;
}

.icon-badge-anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
}

.icon-badge-anchor:not(.is-rail) {
  margin-right: 12px;
}

.menu-unread-pill {
  background: #e11d48;
  color: #ffffff;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1;
  padding: 4px 7px;
  border-radius: 999px;
}

.rail-unread-badge {
  position: absolute;
  top: -6px;
  right: -9px;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 999px;
  background: #e11d48;
  color: #ffffff;
  font-size: 9px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1.5px solid #ffffff;
  pointer-events: none;
}

:deep(.v-list-item--active) {
  background-color: #eef2ff !important;
  color: #4f46e5 !important;
}

.rail-toggle-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #334155;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.rail-toggle-btn:hover {
  background: #eef2ff;
  color: #3730a3;
}

.sound-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #eef2ff;
  color: #3730a3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.sound-btn.subtle {
  background: #f8fafc;
  color: #475569;
}

.sound-btn.is-muted {
  background: #f1f5f9;
  color: #94a3b8;
}

.border-indigo-subtle {
  border: 1px solid rgba(79, 70, 229, 0.2);
}

.logout-trigger {
  color: #e11d48 !important;
  transition: opacity 0.2s;
}

.logout-trigger:hover {
  opacity: 0.8;
}

.breadcrumb-container {
  display: flex;
  align-items: center;
  font-size: 13px;
}

.breadcrumb-root {
  color: #64748b;
  font-weight: 500;
}

.breadcrumb-current {
  display: inline-flex;
  align-items: center;
  background-color: #f1f5f9;
  color: #0f172a;
  font-weight: 700;
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
}

:deep(.v-navigation-drawer__content::-webkit-scrollbar) {
  width: 4px;
}

:deep(.v-navigation-drawer__content::-webkit-scrollbar-thumb) {
  background: #cbd5e1;
  border-radius: 10px;
}

.quick-search-container {
  position: relative;
}

.search-input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 6px 12px;
  width: 260px;
  transition: all 0.2s;
  cursor: text;
}

.search-input-wrapper:focus-within {
  background: #fff;
  border-color: #4f46e5;
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.1);
  width: 300px;
}

.search-icon {
  color: #64748b;
  margin-right: 8px;
}

.global-search-input {
  border: none;
  outline: none;
  background: transparent;
  font-size: 13px;
  width: 100%;
  color: #0f172a;
}

.clear-search-btn {
  cursor: pointer;
  color: #94a3b8;
  font-weight: bold;
  padding: 0 4px;
}

.clear-search-btn:hover {
  color: #0f172a;
}

.search-result-row {
  padding: 10px 12px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: background 0.15s;
}

.search-result-row:hover {
  background: #f8fafc;
}
</style>