<template>
  <div class="edpsby-chat-page">
    <v-alert
      v-if="!checkingAccess && !canChats"
      type="warning"
      variant="tonal"
      rounded="xl"
      class="mb-4"
    >
      Akun Anda belum memiliki izin <strong>can_chats</strong> untuk menggunakan fitur chat internal.
    </v-alert>

    <v-card class="rounded-2xl border elevation-0 chat-shell bg-white">
      <!-- PANEL KIRI: DAFTAR ROOM -->
      <aside class="chat-sidebar border-e">
        <div class="sidebar-top pa-4 border-b">
          <div class="d-flex justify-space-between align-center mb-3">
            <div>
              <h1 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">EDPSBY Chat</h1>
              <div class="text-caption text-slate-500">
                {{ onlineCount }} user online
              </div>
            </div>
            <div class="d-flex" style="gap: 6px;">
              <v-btn
                icon="mdi-account-plus-outline"
                size="small"
                variant="tonal"
                color="indigo-darken-2"
                :disabled="!canChats"
                :title="canCreateGroup ? 'Chat Baru / Grup' : 'Chat Baru (1-on-1)'"
                @click="openNewChatDialog"
              />
              <v-btn
                icon="mdi-refresh"
                size="small"
                variant="text"
                :loading="loadingRooms"
                :disabled="!canChats"
                title="Refresh"
                @click="fetchRooms"
              />
            </div>
          </div>

          <v-text-field
            v-model="roomSearch"
            prepend-inner-icon="mdi-magnify"
            placeholder="Cari chat atau grup..."
            variant="outlined"
            density="compact"
            hide-details
            clearable
            :disabled="!canChats"
            class="bg-slate-50 rounded-lg"
          />
        </div>

        <div class="room-list">
          <div v-if="loadingRooms && !rooms.length" class="pa-6 text-center text-caption text-slate-500">
            Memuat percakapan...
          </div>

          <div v-else-if="!filteredRooms.length" class="pa-6 text-center text-caption text-slate-500">
            Belum ada percakapan. Klik ikon <strong>+</strong> untuk mulai chat.
          </div>

          <button
            v-for="room in filteredRooms"
            :key="room.id"
            type="button"
            class="room-item"
            :class="{ 'is-active': activeRoomId === room.id }"
            @click="selectRoom(room.id)"
          >
            <div class="avatar-wrap">
              <v-avatar size="42" :color="room.room_type === 'GROUP' ? 'indigo-lighten-4' : 'indigo-darken-2'" variant="flat">
                <v-icon v-if="room.room_type === 'GROUP'" icon="mdi-account-group" color="indigo-darken-3" size="20" />
                <span v-else class="text-caption font-weight-bold text-white">
                  {{ initials(roomTitle(room)) }}
                </span>
              </v-avatar>
              <span
                v-if="room.room_type === 'DIRECT'"
                class="online-dot"
                :class="{ 'is-online': isDirectPeerOnline(room) }"
              />
            </div>

            <div class="room-meta">
              <div class="d-flex justify-space-between align-center">
                <span class="room-title text-truncate">{{ roomTitle(room) }}</span>
                <span class="room-time">{{ formatTime(room.last_message_at) }}</span>
              </div>

              <div class="d-flex justify-space-between align-center mt-1" style="gap: 8px;">
                <span class="room-preview text-truncate">
                  {{ roomPreviewText(room) }}
                </span>
                <v-badge
                  v-if="room.unread_count > 0"
                  :content="room.unread_count"
                  color="indigo-darken-2"
                  inline
                />
              </div>
            </div>
          </button>
        </div>
      </aside>

      <!-- PANEL KANAN: RUANG OBROLAN -->
      <section class="chat-main">
        <template v-if="activeRoom">
          <!-- HEADER ROOM -->
          <header class="chat-header px-5 py-3 border-b bg-white d-flex justify-space-between align-center">
            <div class="d-flex align-center" style="gap: 12px;">
              <v-avatar size="40" :color="activeRoom.room_type === 'GROUP' ? 'indigo-lighten-4' : 'indigo-darken-2'">
                <v-icon v-if="activeRoom.room_type === 'GROUP'" icon="mdi-account-group" color="indigo-darken-3" size="20" />
                <span v-else class="text-caption font-weight-bold text-white">
                  {{ initials(roomTitle(activeRoom)) }}
                </span>
              </v-avatar>
              <div>
                <div class="font-weight-bold text-slate-900 text-body-2">{{ roomTitle(activeRoom) }}</div>
                <div class="text-caption" :class="activeRoomSubtitleClass">
                  {{ activeRoomSubtitle }}
                </div>
              </div>
            </div>

            <v-btn
              v-if="activeRoom.room_type === 'GROUP' && activeRoom.my_role === 'ADMIN' && canCreateGroup"
              size="small"
              variant="tonal"
              color="indigo-darken-2"
              prepend-icon="mdi-account-multiple-plus"
              class="text-none font-weight-bold rounded-xl"
              @click="openAddMemberDialog"
            >
              Tambah Anggota
            </v-btn>
          </header>

          <!-- DAFTAR PESAN -->
          <div ref="messageScrollRef" class="chat-messages pa-5">
            <div v-if="loadingMessages" class="text-center text-caption text-slate-500 py-4">
              Memuat pesan...
            </div>

            <div
              v-for="msg in messages"
              :key="msg.id"
              class="message-row"
              :class="{ 'is-mine': isMine(msg.sender_id) }"
            >
              <div class="message-bubble">
                <div
                  v-if="activeRoom.room_type === 'GROUP' && !isMine(msg.sender_id)"
                  class="sender-name"
                >
                  {{ msg.sender_name || msg.sender_email || 'Anggota' }}
                </div>

                <div v-if="msg.attachment_url" class="message-attachment mb-1">
                  <img
                    :src="resolveAttachmentUrl(msg.attachment_url)"
                    :alt="msg.attachment_name || 'Lampiran gambar'"
                    class="chat-image"
                    loading="lazy"
                    @click="openImagePreview(resolveAttachmentUrl(msg.attachment_url), msg.attachment_name)"
                  />
                </div>

                <div v-if="msg.body" class="message-body">{{ msg.body }}</div>

                <div class="message-meta">
                  <span>{{ formatTime(msg.created_at) }}</span>
                  <v-icon
                    v-if="isMine(msg.sender_id)"
                    :icon="isMessageReadByPeer(msg) ? 'mdi-check-all' : 'mdi-check'"
                    size="14"
                    :color="isMessageReadByPeer(msg) ? 'indigo-darken-2' : 'grey'"
                  />
                </div>
              </div>
            </div>

            <div v-if="!loadingMessages && !messages.length" class="text-center text-caption text-slate-400 my-auto py-10">
              Mulai percakapan dengan mengirim pesan atau paste screenshot (Ctrl+V).
            </div>
          </div>

          <!-- TYPING INDICATOR -->
          <div v-if="typingLabel" class="px-5 py-1 text-caption text-indigo-darken-2 bg-slate-50 border-t">
            {{ typingLabel }}
          </div>

          <!-- PREVIEW GAMBAR SEBELUM KIRIM -->
          <div v-if="pendingImagePreview" class="pending-attachment-bar px-4 py-2 bg-white border-t d-flex align-center justify-space-between">
            <div class="d-flex align-center" style="gap: 10px; min-width: 0;">
              <img :src="pendingImagePreview" alt="Preview screenshot" class="pending-thumb" />
              <div class="text-truncate">
                <div class="text-caption font-weight-bold text-slate-800 text-truncate">
                  {{ pendingImage?.name || 'screenshot.png' }}
                </div>
                <div class="text-caption text-slate-500">
                  {{ formatFileSize(pendingImage?.size) }} · Siap dikirim
                </div>
              </div>
            </div>
            <v-btn
              icon="mdi-close"
              size="x-small"
              variant="tonal"
              color="error"
              @click="clearPendingImage"
            />
          </div>

          <!-- INPUT PESAN -->
          <footer class="chat-footer pa-3 border-t bg-white d-flex align-end" style="gap: 8px;">
            <input
              ref="fileInputRef"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              class="d-none"
              @change="handleFileSelect"
            />

            <v-btn
              icon="mdi-image-plus-outline"
              variant="text"
              color="indigo-darken-2"
              disabled
              title="Pilih gambar"
              @click="fileInputRef?.click()"
            />

            <v-textarea
              v-model="draftMessage"
              placeholder="Ketik pesan atau Ctrl+V screenshot... (Enter kirim, Shift+Enter baris baru)"
              variant="outlined"
              density="compact"
              rows="1"
              max-rows="4"
              auto-grow
              hide-details
              :disabled="!canChats || sendingMessage"
              class="flex-grow-1 rounded-xl"
              @keydown="handleKeydown"
              @input="emitTyping"
              @paste="handlePasteImage"
            />

            <v-btn
              color="indigo-darken-2"
              icon="mdi-send"
              rounded="xl"
              :disabled="!canChats || (!draftMessage.trim() && !pendingImage) || sendingMessage"
              :loading="sendingMessage"
              @click="sendMessage"
            />
          </footer>
        </template>

        <div v-else class="empty-chat-state">
          <v-icon icon="mdi-forum-outline" size="52" color="indigo-lighten-2" class="mb-2" />
          <div class="font-weight-bold text-slate-700">Pilih percakapan di sebelah kiri</div>
          <div class="text-caption text-slate-500">Chat user-to-user atau grup internal EDPSBY Workspace</div>
        </div>
      </section>
    </v-card>

    <!-- DIALOG PREVIEW GAMBAR (WITH ZOOM & PAN) -->
    <v-dialog
      v-model="imagePreviewDialog.show"
      max-width="none"
      width="min(94vw, 1360px)"
      @update:model-value="(val) => !val && resetZoom()"
    >
      <v-card class="rounded-2xl pa-3 bg-white">
        <div class="d-flex justify-space-between align-center mb-2 px-1" style="gap: 8px;">
          <span class="text-caption font-weight-bold text-slate-800 text-truncate">
            {{ imagePreviewDialog.name || 'Gambar' }}
          </span>

          <div class="d-flex align-center" style="gap: 4px;">
            <v-btn
              icon="mdi-magnify-minus-outline"
              size="small"
              variant="text"
              title="Perkecil"
              :disabled="zoomLevel <= 0.5"
              @click="zoomOut"
            />
            <span class="text-caption font-weight-bold text-slate-700" style="min-width: 46px; text-align: center;">
              {{ Math.round(zoomLevel * 100) }}%
            </span>
            <v-btn
              icon="mdi-magnify-plus-outline"
              size="small"
              variant="text"
              title="Perbesar"
              :disabled="zoomLevel >= 3.5"
              @click="zoomIn"
            />
            <v-btn
              icon="mdi-refresh"
              size="small"
              variant="text"
              title="Reset zoom"
              @click="resetZoom"
            />
            <v-btn
              icon="mdi-close"
              size="small"
              variant="text"
              @click="imagePreviewDialog.show = false"
            />
          </div>
        </div>

        <div
          class="lightbox-stage"
          @wheel.prevent="handleWheelZoom"
          @pointerdown="startDrag"
          @pointermove="onDrag"
          @pointerup="stopDrag"
          @pointercancel="stopDrag"
        >
          <img
            :src="imagePreviewDialog.url"
            :alt="imagePreviewDialog.name"
            class="lightbox-image"
            :class="{ 'is-zoomed': zoomLevel > 1, 'is-dragging': isDragging }"
            :style="{
              transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`
            }"
            draggable="false"
            @dblclick="toggleZoom"
          />
        </div>
      </v-card>
    </v-dialog>

    <!-- DIALOG CHAT BARU / GRUP BARU -->
    <v-dialog v-model="newChatDialog.show" max-width="480" persistent>
      <v-card class="rounded-2xl pa-5 elevation-4">
        <div class="d-flex justify-space-between align-center mb-3">
          <h3 class="text-subtitle-1 font-weight-bold text-slate-900">Mulai Percakapan</h3>
          <v-btn icon="mdi-close" size="small" variant="text" @click="newChatDialog.show = false" />
        </div>

        <v-btn-toggle
          v-if="canCreateGroup"
          v-model="newChatDialog.mode"
          mandatory
          density="compact"
          color="indigo-darken-2"
          class="mb-4"
        >
          <v-btn value="direct" class="text-none font-weight-bold">User to User</v-btn>
          <v-btn value="group" class="text-none font-weight-bold">Grup Baru</v-btn>
        </v-btn-toggle>

        <template v-if="newChatDialog.mode === 'direct' || !canCreateGroup">
          <v-autocomplete
            v-model="newChatDialog.targetUserId"
            :items="selectableUsers"
            item-title="label"
            item-value="id"
            label="Pilih Akun EDPSBY"
            variant="outlined"
            density="comfortable"
            hide-details
          />
        </template>

        <template v-else>
          <v-text-field
            v-model="newChatDialog.groupName"
            label="Nama Grup (contoh: Tim EDP & SP Lamongan)"
            variant="outlined"
            density="comfortable"
            class="mb-3"
            hide-details
          />
          <v-autocomplete
            v-model="newChatDialog.memberIds"
            :items="selectableUsers"
            item-title="label"
            item-value="id"
            label="Pilih Anggota Grup"
            variant="outlined"
            density="comfortable"
            multiple
            chips
            closable-chips
            hide-details
          />
        </template>

        <div class="d-flex justify-end mt-5" style="gap: 8px;">
          <v-btn variant="text" class="text-none rounded-xl" @click="newChatDialog.show = false">Batal</v-btn>
          <v-btn
            color="indigo-darken-2"
            class="text-none font-weight-bold rounded-xl px-5"
            :loading="newChatDialog.saving"
            @click="createConversation"
          >
            Buat
          </v-btn>
        </div>
      </v-card>
    </v-dialog>

    <!-- DIALOG TAMBAH ANGGOTA GRUP -->
    <v-dialog v-model="addMemberDialog.show" max-width="440" persistent>
      <v-card class="rounded-2xl pa-5 elevation-4">
        <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-3">Tambah Anggota Grup</h3>
        <v-autocomplete
          v-model="addMemberDialog.memberIds"
          :items="selectableUsers"
          item-title="label"
          item-value="id"
          label="Pilih User"
          variant="outlined"
          density="comfortable"
          multiple
          chips
          closable-chips
          hide-details
        />
        <div class="d-flex justify-end mt-5" style="gap: 8px;">
          <v-btn variant="text" class="text-none rounded-xl" @click="addMemberDialog.show = false">Batal</v-btn>
          <v-btn
            color="indigo-darken-2"
            class="text-none font-weight-bold rounded-xl px-5"
            :loading="addMemberDialog.saving"
            @click="submitAddMembers"
          >
            Simpan
          </v-btn>
        </div>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="toast.show" :color="toast.color" location="top right" timeout="3000" rounded="pill">
      {{ toast.message }}
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { io, type Socket } from 'socket.io-client'
import { useNuxtApp, useRuntimeConfig } from '#imports'
import { useChatUnread } from '~/composables/useChatUnread'

definePageMeta({
  layout: 'admin',
  middleware: ['auth-menu']
})

const { $api } = useNuxtApp()
const config = useRuntimeConfig()
const apiBaseRaw = String((config.public as any)?.apiBase || 'http://localhost:8090')
const socketOrigin = apiBaseRaw.replace(/\/api\/?$/, '')

const { setTotalUnread, playNotificationSound } = useChatUnread()

const rooms = ref<any[]>([])
const users = ref<any[]>([])
const onlineUserIds = ref<Set<string>>(new Set())
const activeRoomId = ref<string | null>(null)
const messages = ref<any[]>([])
const draftMessage = ref('')
const roomSearch = ref('')
const loadingRooms = ref(false)
const loadingMessages = ref(false)
const sendingMessage = ref(false)
const checkingAccess = ref(true)
const canChats = ref(false)
const canCreateGroup = ref(false)
const messageScrollRef = ref<HTMLElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const pendingImage = ref<File | null>(null)
const pendingImagePreview = ref<string | null>(null)
const typingByRoom = reactive<Record<string, Set<string>>>({})

const imagePreviewDialog = reactive({
  show: false,
  url: '',
  name: ''
})

const zoomLevel = ref(1)
const panOffset = reactive({ x: 0, y: 0 })
const isDragging = ref(false)
let dragOrigin = { x: 0, y: 0 }

const currentUser = ref<{ id: string | null; name: string | null; email: string | null }>({
  id: null,
  name: null,
  email: null
})

const toast = reactive({ show: false, message: '', color: 'indigo-darken-2' })
const notify = (message: string, color = 'indigo-darken-2') => {
  toast.message = message
  toast.color = color
  toast.show = true
}

const newChatDialog = reactive({
  show: false,
  mode: 'direct' as 'direct' | 'group',
  targetUserId: null as string | null,
  groupName: '',
  memberIds: [] as string[],
  saving: false
})

const addMemberDialog = reactive({
  show: false,
  memberIds: [] as string[],
  saving: false
})

let socket: Socket | null = null
let typingTimer: ReturnType<typeof setTimeout> | null = null

const activeRoom = computed(() => rooms.value.find((r) => r.id === activeRoomId.value) || null)

const selectableUsers = computed(() =>
  users.value.filter((u) => String(u.id) !== String(currentUser.value.id))
)

const onlineCount = computed(() => onlineUserIds.value.size)

const isMine = (senderId: any) => Boolean(currentUser.value.id && String(senderId) === String(currentUser.value.id))

const initials = (text?: string | null) => {
  const parts = String(text || 'U').trim().split(/\s+/)
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'U'
}

const getDirectPeer = (room: any) => {
  const members = room?.members || []
  return members.find((m: any) => String(m.user_id) !== String(currentUser.value.id)) || null
}

const isDirectPeerOnline = (room: any) => {
  const peer = getDirectPeer(room)
  if (!peer) return false
  return onlineUserIds.value.has(String(peer.user_id))
}

const roomTitle = (room: any) => {
  if (!room) return 'Chat'
  if (room.room_type === 'GROUP') return room.name || 'Grup'
  const peer = getDirectPeer(room)
  return peer?.name || peer?.email || 'Pengguna'
}

const roomPreviewText = (room: any) => {
  if (room?.last_message_body) return room.last_message_body
  if (room?.last_message_type === 'image') {
    return `[Gambar] ${room.last_message_attachment_name || 'screenshot.png'}`
  }
  return 'Belum ada pesan'
}

const resolveAttachmentUrl = (url?: string | null) => {
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url
  return `${socketOrigin}${url.startsWith('/') ? '' : '/'}${url}`
}

const formatFileSize = (bytes?: number | null) => {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const clampZoom = (val: number) => Math.min(3.5, Math.max(0.5, Number(val.toFixed(2))))

const resetZoom = () => {
  zoomLevel.value = 1
  panOffset.x = 0
  panOffset.y = 0
  isDragging.value = false
}

const zoomIn = () => {
  zoomLevel.value = clampZoom(zoomLevel.value + 0.25)
}

const zoomOut = () => {
  const next = clampZoom(zoomLevel.value - 0.25)
  zoomLevel.value = next
  if (next <= 1) {
    panOffset.x = 0
    panOffset.y = 0
  }
}

const toggleZoom = () => {
  if (zoomLevel.value > 1) resetZoom()
  else zoomLevel.value = 2
}

const handleWheelZoom = (e: WheelEvent) => {
  if (e.deltaY < 0) zoomIn()
  else zoomOut()
}

const startDrag = (e: PointerEvent) => {
  if (zoomLevel.value <= 1) return
  isDragging.value = true
  dragOrigin = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y }
  ;(e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId)
}

const onDrag = (e: PointerEvent) => {
  if (!isDragging.value) return
  panOffset.x = e.clientX - dragOrigin.x
  panOffset.y = e.clientY - dragOrigin.y
}

const stopDrag = () => {
  isDragging.value = false
}

const setPendingImage = (file: File) => {
  if (!file.type.startsWith('image/')) {
    notify('Hanya file gambar yang didukung', 'error')
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    notify('Ukuran gambar maksimal 5 MB', 'error')
    return
  }
  if (pendingImagePreview.value) {
    URL.revokeObjectURL(pendingImagePreview.value)
  }
  pendingImage.value = file
  pendingImagePreview.value = URL.createObjectURL(file)
}

const clearPendingImage = () => {
  if (pendingImagePreview.value) {
    URL.revokeObjectURL(pendingImagePreview.value)
  }
  pendingImage.value = null
  pendingImagePreview.value = null
  if (fileInputRef.value) fileInputRef.value.value = ''
}

const handlePasteImage = (e: ClipboardEvent) => {
  const items = e.clipboardData?.items
  if (!items) return

  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (!file) continue
      e.preventDefault()
      const ext = (item.type.split('/')[1] || 'png').replace('jpeg', 'jpg')
      const namedFile =
        file.name && file.name !== 'image.png'
          ? file
          : new File([file], `screenshot-${Date.now()}.${ext}`, { type: file.type })
      setPendingImage(namedFile)
      break
    }
  }
}

const handleFileSelect = (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) setPendingImage(file)
}

const openImagePreview = (url: string, name?: string) => {
  resetZoom()
  imagePreviewDialog.url = url
  imagePreviewDialog.name = name || 'Gambar'
  imagePreviewDialog.show = true
}

const activeRoomSubtitle = computed(() => {
  const r = activeRoom.value
  if (!r) return ''
  if (r.room_type === 'GROUP') {
    const count = (r.members || []).length
    const onlineInGroup = (r.members || []).filter((m: any) => onlineUserIds.value.has(String(m.user_id))).length
    return `${count} anggota · ${onlineInGroup} online`
  }
  return isDirectPeerOnline(r) ? 'Online' : 'Offline'
})

const activeRoomSubtitleClass = computed(() => {
  const r = activeRoom.value
  if (r?.room_type === 'DIRECT' && isDirectPeerOnline(r)) return 'text-success font-weight-semibold'
  return 'text-slate-500'
})

const filteredRooms = computed(() => {
  const q = roomSearch.value.trim().toLowerCase()
  if (!q) return rooms.value
  return rooms.value.filter((r) => roomTitle(r).toLowerCase().includes(q))
})

const typingLabel = computed(() => {
  const rid = activeRoomId.value
  if (!rid || !typingByRoom[rid]?.size) return ''
  const ids = Array.from(typingByRoom[rid]).filter((id) => id !== currentUser.value.id)
  if (!ids.length) return ''
  const names = ids.map((id) => {
    const m = activeRoom.value?.members?.find((x: any) => String(x.user_id) === String(id))
    return m?.name || m?.email || 'Seseorang'
  })
  return `${names.join(', ')} sedang mengetik...`
})

const isMessageReadByPeer = (msg: any) => {
  const r = activeRoom.value
  if (!r) return false
  const msgTime = new Date(msg.created_at).getTime()
  const peers = (r.members || []).filter((m: any) => String(m.user_id) !== String(currentUser.value.id))
  if (!peers.length) return false
  if (r.room_type === 'DIRECT') {
    const readAt = peers[0]?.last_read_at ? new Date(peers[0].last_read_at).getTime() : 0
    return readAt >= msgTime
  }
  return peers.some((m: any) => (m.last_read_at ? new Date(m.last_read_at).getTime() : 0) >= msgTime)
}

const formatTime = (dateStr?: string | null) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

const syncGlobalUnread = () => {
  const sum = rooms.value.reduce((acc, r) => acc + (Number(r.unread_count) || 0), 0)
  setTotalUnread(sum)
}

const scrollToBottom = async () => {
  await nextTick()
  if (messageScrollRef.value) {
    messageScrollRef.value.scrollTop = messageScrollRef.value.scrollHeight
  }
}

const loadCurrentUser = () => {
  try {
    const raw = localStorage.getItem('user_data')
    if (!raw) return
    const parsed = JSON.parse(raw)
    const u = parsed?.user || parsed
    const uid = u?.id ?? u?.user_id ?? u?.userId ?? null
    currentUser.value = {
      id: uid != null ? String(uid) : null,
      name: u?.name || null,
      email: u?.email || null
    }
    canChats.value = Boolean(u?.can_chats)
    canCreateGroup.value = Boolean(u?.can_create_group)
  } catch {}
}

const loadChatAccess = async () => {
  checkingAccess.value = true
  try {
    const res: any = await $api('/chat/me', { method: 'GET' }).catch(() => null)
    if (res?.data) {
      canChats.value = Boolean(res.data.can_chats)
      canCreateGroup.value = Boolean(res.data.can_create_group)
    }
  } finally {
    checkingAccess.value = false
  }
}

const fetchUsers = async () => {
  if (!canChats.value) {
    users.value = []
    return
  }
  try {
    const res: any = await $api('/chat/users', { method: 'GET' }).catch(() => null)
    const raw = res?.data || (Array.isArray(res) ? res : [])
    users.value = raw.map((u: any) => {
      const spSuffix = u.kode_spoint ? ` · ${u.kode_spoint}` : ''
      return {
        id: String(u.id),
        label: `${u.name || u.email} (${u.email || ''}${spSuffix})`
      }
    })
  } catch {}
}

const fetchRooms = async () => {
  if (!canChats.value) return
  loadingRooms.value = true
  try {
    const [roomsRes, onlineRes]: any[] = await Promise.all([
      $api('/chat/rooms', { method: 'GET' }),
      $api('/chat/online', { method: 'GET' }).catch(() => ({ data: [] }))
    ])
    rooms.value = roomsRes?.data || []
    onlineUserIds.value = new Set((onlineRes?.data || []).map((id: any) => String(id)))
    syncGlobalUnread()

    if (!activeRoomId.value && rooms.value.length) {
      await selectRoom(rooms.value[0].id)
    }
  } catch (err: any) {
    notify(err?.data?.message || 'Gagal memuat daftar chat', 'error')
  } finally {
    loadingRooms.value = false
  }
}

const selectRoom = async (roomId: string) => {
  activeRoomId.value = roomId
  loadingMessages.value = true
  try {
    const res: any = await $api(`/chat/rooms/${roomId}/messages`, { method: 'GET' })
    messages.value = res?.data || []
    await scrollToBottom()

    await $api(`/chat/rooms/${roomId}/read`, { method: 'POST' }).catch(() => null)
    const targetRoom = rooms.value.find((r) => r.id === roomId)
    if (targetRoom) targetRoom.unread_count = 0
    syncGlobalUnread()
  } catch (err: any) {
    notify(err?.data?.message || 'Gagal memuat pesan', 'error')
  } finally {
    loadingMessages.value = false
  }
}

const sendMessage = async () => {
  const body = draftMessage.value.trim()
  const file = pendingImage.value
  if ((!body && !file) || !activeRoomId.value || !canChats.value) return

  sendingMessage.value = true
  try {
    let attachmentPayload: Record<string, any> = {}

    if (file) {
      const formData = new FormData()
      formData.append('file', file)
      const uploadRes: any = await $api(`/chat/rooms/${activeRoomId.value}/upload`, {
        method: 'POST',
        body: formData
      })
      if (!uploadRes?.data?.attachment_url) {
        throw new Error('Upload gambar gagal')
      }
      attachmentPayload = uploadRes.data
    }

    await $api(`/chat/rooms/${activeRoomId.value}/messages`, {
      method: 'POST',
      body: {
        body,
        ...attachmentPayload
      }
    })

    draftMessage.value = ''
    clearPendingImage()
    socket?.emit('chat:typing', { roomId: activeRoomId.value, isTyping: false })
  } catch (err: any) {
    notify(err?.data?.message || err?.message || 'Gagal mengirim pesan', 'error')
  } finally {
    sendingMessage.value = false
  }
}

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    sendMessage()
  }
}

const emitTyping = () => {
  if (!socket || !activeRoomId.value || !canChats.value) return
  socket.emit('chat:typing', { roomId: activeRoomId.value, isTyping: true })
  if (typingTimer) clearTimeout(typingTimer)
  typingTimer = setTimeout(() => {
    socket?.emit('chat:typing', { roomId: activeRoomId.value, isTyping: false })
  }, 1200)
}

const openNewChatDialog = () => {
  newChatDialog.mode = 'direct'
  newChatDialog.targetUserId = null
  newChatDialog.groupName = ''
  newChatDialog.memberIds = []
  newChatDialog.show = true
}

const createConversation = async () => {
  newChatDialog.saving = true
  try {
    let roomId: string | null = null
    if (newChatDialog.mode === 'direct') {
      if (!newChatDialog.targetUserId) return notify('Pilih akun tujuan dulu', 'error')
      const res: any = await $api('/chat/rooms/direct', {
        method: 'POST',
        body: { target_user_id: newChatDialog.targetUserId }
      })
      roomId = res?.data?.id || null
    } else {
      if (!canCreateGroup.value) return notify('Akun Anda tidak memiliki izin membuat grup', 'error')
      if (!newChatDialog.groupName.trim()) return notify('Nama grup wajib diisi', 'error')
      if (!newChatDialog.memberIds.length) return notify('Pilih minimal 1 anggota grup', 'error')
      const res: any = await $api('/chat/rooms/group', {
        method: 'POST',
        body: { name: newChatDialog.groupName.trim(), member_ids: newChatDialog.memberIds }
      })
      roomId = res?.data?.id || null
    }

    newChatDialog.show = false
    await fetchRooms()
    socket?.emit('chat:join_rooms')
    if (roomId) await selectRoom(roomId)
  } catch (err: any) {
    notify(err?.data?.message || 'Gagal membuat percakapan', 'error')
  } finally {
    newChatDialog.saving = false
  }
}

const openAddMemberDialog = () => {
  addMemberDialog.memberIds = []
  addMemberDialog.show = true
}

const submitAddMembers = async () => {
  if (!activeRoomId.value || !addMemberDialog.memberIds.length) return
  addMemberDialog.saving = true
  try {
    await $api(`/chat/rooms/${activeRoomId.value}/members`, {
      method: 'POST',
      body: { member_ids: addMemberDialog.memberIds }
    })
    addMemberDialog.show = false
    notify('Anggota grup berhasil ditambahkan')
    await fetchRooms()
  } catch (err: any) {
    notify(err?.data?.message || 'Gagal menambah anggota', 'error')
  } finally {
    addMemberDialog.saving = false
  }
}

const initSocket = () => {
  const token =
    localStorage.getItem('auth_token') ||
    localStorage.getItem('access_token') ||
    localStorage.getItem('token') ||
    ''

  socket = io(socketOrigin, {
    auth: token ? { token } : undefined
  })

  socket.on('connect', () => {
    if (currentUser.value.id) {
      socket?.emit('auth:identify', { user_id: currentUser.value.id })
    }
    socket?.emit('chat:join_rooms')
  })

  socket.on('presence:snapshot', (ids: string[]) => {
    onlineUserIds.value = new Set((ids || []).map(String))
  })

  socket.on('user:status', ({ user_id, online }: { user_id: string; online: boolean }) => {
    const next = new Set(onlineUserIds.value)
    if (online) next.add(String(user_id))
    else next.delete(String(user_id))
    onlineUserIds.value = next
  })

  socket.on('room:created', async () => {
    await fetchRooms()
    socket?.emit('chat:join_rooms')
  })

  socket.on('room:members_updated', async () => {
    await fetchRooms()
  })

  socket.on('room:read', ({ room_id, user_id, last_read_at }: any) => {
    const room = rooms.value.find((r) => r.id === room_id)
    if (!room) return
    const member = (room.members || []).find((m: any) => String(m.user_id) === String(user_id))
    if (member) member.last_read_at = last_read_at
  })

  socket.on('chat:typing', ({ room_id, user_id, is_typing }: any) => {
    if (!typingByRoom[room_id]) typingByRoom[room_id] = new Set()
    if (is_typing) typingByRoom[room_id].add(String(user_id))
    else typingByRoom[room_id].delete(String(user_id))
  })

  socket.on('message:new', async (msg: any) => {
    const room = rooms.value.find((r) => r.id === msg.room_id)
    if (room) {
      room.last_message_body = msg.body
      room.last_message_type = msg.message_type
      room.last_message_attachment_name = msg.attachment_name
      room.last_message_at = msg.created_at
      rooms.value = [
        room,
        ...rooms.value.filter((r) => r.id !== room.id)
      ]
    } else {
      await fetchRooms()
    }

    if (msg.room_id === activeRoomId.value) {
      if (!messages.value.some((m) => m.id === msg.id)) {
        messages.value.push(msg)
        await scrollToBottom()
      }
      if (!isMine(msg.sender_id)) {
        if (document.hidden) playNotificationSound()
        await $api(`/chat/rooms/${msg.room_id}/read`, { method: 'POST' }).catch(() => null)
        if (room) room.unread_count = 0
      }
    } else if (room && !isMine(msg.sender_id)) {
      room.unread_count = (room.unread_count || 0) + 1
      playNotificationSound()
    }

    syncGlobalUnread()
  })
}

onMounted(async () => {
  loadCurrentUser()
  await loadChatAccess()
  if (!canChats.value) return
  await Promise.all([fetchUsers(), fetchRooms()])
  initSocket()
})

onBeforeUnmount(() => {
  if (typingTimer) clearTimeout(typingTimer)
  clearPendingImage()
  socket?.disconnect()
  socket = null
})
</script>

<style scoped>
.edpsby-chat-page {
  max-width: 1220px;
  margin: 0 auto;
  padding: 6px 0 24px;
}

.chat-shell {
  display: grid;
  grid-template-columns: 330px 1fr;
  height: calc(100vh - 140px);
  min-height: 540px;
  overflow: hidden;
}

.chat-sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #ffffff;
}

.room-list {
  flex: 1 1 auto;
  overflow-y: auto;
}

.room-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  text-align: left;
  border-bottom: 1px solid #f1f5f9;
  transition: background-color 0.15s ease;
}

.room-item:hover {
  background: #f8fafc;
}

.room-item.is-active {
  background: #eef2ff;
}

.avatar-wrap {
  position: relative;
  flex-shrink: 0;
}

.online-dot {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #94a3b8;
  border: 2px solid #ffffff;
}

.online-dot.is-online {
  background: #16a34a;
}

.room-meta {
  flex: 1 1 auto;
  min-width: 0;
}

.room-title {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}

.room-time {
  font-size: 11px;
  color: #64748b;
  flex-shrink: 0;
}

.room-preview {
  font-size: 12px;
  color: #64748b;
}

.chat-main {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #f8fafc;
}

.chat-messages {
  flex: 1 1 auto;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.message-row {
  display: flex;
  justify-content: flex-start;
}

.message-row.is-mine {
  justify-content: flex-end;
}

.message-bubble {
  max-width: 72%;
  padding: 9px 12px;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.message-row.is-mine .message-bubble {
  background: #e0e7ff;
  border-color: #c7d2fe;
}

.sender-name {
  font-size: 11px;
  font-weight: 700;
  color: #3730a3;
  margin-bottom: 2px;
}

.chat-image {
  display: block;
  max-width: 320px;
  max-height: 280px;
  width: auto;
  height: auto;
  border-radius: 10px;
  cursor: zoom-in;
  object-fit: contain;
}

.message-body {
  font-size: 13.5px;
  color: #0f172a;
  white-space: pre-wrap;
  word-break: break-word;
}

.message-meta {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  font-size: 10.5px;
  color: #64748b;
}

.pending-thumb {
  width: 48px;
  height: 48px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  flex-shrink: 0;
}

.lightbox-stage {
  width: 100%;
  height: 80vh;
  background: #cbcdcf;
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}

.lightbox-image {
  display: block;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  border-radius: 8px;
  object-fit: contain;
  cursor: zoom-in;
  user-select: none;
  transition: transform 0.12s ease-out;
}

.lightbox-image.is-zoomed {
  cursor: grab;
}

.lightbox-image.is-dragging {
  cursor: grabbing;
  transition: none;
}

.empty-chat-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

@media (max-width: 900px) {
  .chat-shell {
    grid-template-columns: 1fr;
    height: auto;
  }
  .chat-sidebar {
    max-height: 260px;
    border-e: 0;
    border-bottom: 1px solid #e2e8f0;
  }
  .chat-main {
    min-height: 440px;
  }
}
</style>