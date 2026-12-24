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
            v-for="(room, idx) in filteredRooms"
            :key="room?.id ?? idx"
            type="button"
            class="room-item"
            :class="{
              'is-active': activeRoomId === room.id,
              'has-unread-mention': roomMentionCount(room) > 0
            }"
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

              <div class="d-flex justify-space-between align-center mt-1" style="gap: 6px;">
                <span class="room-preview text-truncate">
                  {{ roomPreviewText(room) }}
                </span>
                <div class="d-flex align-center flex-shrink-0" style="gap: 4px;">
                  <button
                    v-if="roomMentionCount(room) > 0"
                    type="button"
                    class="mention-badge"
                    :title="`${roomMentionCount(room)} pesan men-tag Anda — klik untuk lompat`"
                    @click.stop="openRoomAtMention(room)"
                  >
                    @{{ roomMentionCount(room) }}
                  </button>
                  <v-badge
                    v-if="room.unread_count > 0"
                    :content="room.unread_count"
                    color="indigo-darken-2"
                    inline
                  />
                </div>
              </div>
            </div>
          </button>
        </div>
      </aside>

      <!-- PANEL KANAN: RUANG OBROLAN -->
      <section class="chat-main position-relative">
        <template v-if="activeRoom">
          <!-- HEADER ROOM -->
          <header class="chat-header px-5 py-3 border-b bg-white d-flex justify-space-between align-center" style="gap: 12px;">
            <div class="d-flex align-center min-w-0" style="gap: 12px;">
              <v-avatar size="40" :color="activeRoom.room_type === 'GROUP' ? 'indigo-lighten-4' : 'indigo-darken-2'">
                <v-icon v-if="activeRoom.room_type === 'GROUP'" icon="mdi-account-group" color="indigo-darken-3" size="20" />
                <span v-else class="text-caption font-weight-bold text-white">
                  {{ initials(roomTitle(activeRoom)) }}
                </span>
              </v-avatar>
              <div class="min-w-0">
                <div class="font-weight-bold text-slate-900 text-body-2 text-truncate">{{ roomTitle(activeRoom) }}</div>
                <div class="text-caption" :class="activeRoomSubtitleClass">
                  {{ activeRoomSubtitle }}
                </div>
              </div>
            </div>

            <div class="d-flex align-center flex-shrink-0" style="gap: 8px; position: relative; z-index: 2;">
              <v-btn
                v-if="activeRoom.room_type === 'GROUP' && activeMentionCount > 0"
                size="small"
                variant="tonal"
                color="amber-darken-4"
                prepend-icon="mdi-at"
                class="text-none font-weight-bold rounded-xl"
                @click.stop="cycleNextMention"
              >
                {{ activeMentionCount }} @Tag
              </v-btn>

              <v-btn
                v-if="activeRoom.room_type === 'GROUP'"
                type="button"
                size="small"
                variant="tonal"
                color="indigo-darken-3"
                prepend-icon="mdi-account-group-outline"
                class="text-none font-weight-bold rounded-xl"
                @click.stop="openManageMembersDialog"
              >
                Anggota ({{ activeRoomMembers.length }})
              </v-btn>

              <v-btn
                v-if="activeRoom.room_type === 'GROUP' && activeRoom.my_role === 'ADMIN' && canCreateGroup"
                type="button"
                size="small"
                variant="tonal"
                color="indigo-darken-2"
                prepend-icon="mdi-account-multiple-plus"
                class="text-none font-weight-bold rounded-xl"
                @click.stop="openAddMemberDialog"
              >
                Tambah Anggota
              </v-btn>
            </div>
          </header>

          <!-- DAFTAR PESAN -->
          <div ref="messageScrollRef" class="chat-messages pa-5">
            <div v-if="loadingMessages" class="text-center text-caption text-slate-500 py-4">
              Memuat pesan...
            </div>

            <div
              v-for="(msg, idx) in messages"
              :key="msg?.id ?? idx"
              :ref="(el) => msg && setMessageRef(msg.id, el)"
              class="message-row"
              :class="{
                'is-mine': isMine(msg.sender_id),
                'is-highlighted': highlightedMessageId === msg.id
              }"
            >
              <div
                class="message-bubble"
                :class="{ 'is-mentioned-me': isMessageMentionedMe(msg) }"
              >
                <!-- HEADER PENGIRIM + PILL @ALL / TAG -->
                <div
                  v-if="activeRoom.room_type === 'GROUP' && !isMine(msg.sender_id)"
                  class="sender-header"
                >
                  <span class="sender-name">
                    {{ msg.sender_name || msg.sender_email || 'Anggota' }}
                  </span>
                  <span v-if="isMessageMentionAll(msg)" class="mention-tag-pill is-all">@all</span>
                  <span v-else-if="isMessageMentionedMe(msg)" class="mention-tag-pill">Tag Anda</span>
                </div>

                <div v-else-if="activeRoom.room_type === 'GROUP' && isMine(msg.sender_id) && isMessageMentionAll(msg)" class="sender-header justify-end">
                  <span class="mention-tag-pill is-all">@all</span>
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

                <div v-if="msg.body" class="message-body">
                  <template v-for="(part, pIdx) in parseBodySegments(msg.body)" :key="pIdx">
                    <span
                      v-if="part.isMention"
                      class="mention-highlight"
                      :class="{ 'is-all': part.isAll }"
                    >
                      {{ part.text }}
                    </span>
                    <span v-else>{{ part.text }}</span>
                  </template>
                </div>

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
              Mulai percakapan dengan mengirim pesan, tag @user / @all, atau paste screenshot (Ctrl+V).
            </div>
          </div>

          <!-- FLOATING PILL RINGKAS DI POJOK KANAN BAWAH -->
          <v-btn
            v-if="activeRoom.room_type === 'GROUP' && activeMentionCount > 0"
            class="mention-fab"
            color="amber-darken-3"
            size="small"
            rounded="pill"
            icon="mdi-at"
            elevation="3"
            :title="`Klik untuk lompat ke pesan @Tag (${activeMentionCount} belum dibaca)`"
            @click="cycleNextMention"
          />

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

          <!-- INPUT PESAN + POPUP @MENTION -->
          <footer class="chat-footer pa-3 border-t bg-white position-relative">
            <!-- POPUP AUTOCOMPLETE @USER & @ALL -->
            <div v-if="showMentionMenu && activeRoom.room_type === 'GROUP'" class="mention-popover elevation-6">
              <div class="mention-popover-header">
                Tag anggota grup ({{ mentionQuery ? `@${mentionQuery}` : 'semua' }})
              </div>
              <button
                v-for="(item, idx) in safeMentionCandidates"
                :key="item.id || idx"
                type="button"
                class="mention-option"
                :class="{ 'is-selected': idx === mentionSelectedIndex }"
                @mousedown.prevent="applyMentionCandidate(item)"
              >
                <span class="mention-option-avatar" :class="{ 'is-all': item.isAll }">
                  {{ item.isAll ? '@' : initials(item.name) }}
                </span>
                <div class="min-w-0 flex-grow-1">
                  <div class="text-caption font-weight-bold text-slate-900 text-truncate">
                    {{ item.isAll ? '@all · Semua anggota grup' : `@${item.name}` }}
                  </div>
                  <div v-if="!item.isAll && item.email" class="text-xxs text-slate-500 text-truncate">
                    {{ item.email }}
                  </div>
                </div>
              </button>
              <div v-if="!safeMentionCandidates.length" class="pa-3 text-caption text-slate-400">
                Tidak ada anggota cocok
              </div>
            </div>

            <div class="d-flex align-end" style="gap: 8px;">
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
                title="Gambar hanya bisa via Ctrl+V"
                @click="fileInputRef?.click()"
              />

              <v-textarea
                ref="draftTextareaRef"
                v-model="draftMessage"
                placeholder="Ketik pesan, @tag user / @all, atau Ctrl+V screenshot... (Enter kirim, Shift+Enter baris baru)"
                variant="outlined"
                density="compact"
                rows="1"
                max-rows="4"
                auto-grow
                hide-details
                :disabled="!canChats || sendingMessage"
                class="flex-grow-1 rounded-xl"
                @keydown="handleKeydown"
                @input="handleDraftInput"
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
            </div>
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
      scroll-strategy="none"
      teleport="body"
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
    <v-dialog v-model="newChatDialog.show" max-width="480" scroll-strategy="none" teleport="body" persistent>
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

    <!-- DIALOG TAMBAH ANGGOTA GRUP (+ ADD ALL, HANYA NON-ANGGOTA) -->
    <v-dialog v-model="addMemberDialog.show" max-width="460" scroll-strategy="none" teleport="body" persistent>
      <v-card class="rounded-2xl pa-5 elevation-4">
        <div class="d-flex justify-space-between align-center mb-3">
          <div>
            <h3 class="text-subtitle-1 font-weight-bold text-slate-900">Tambah Anggota Grup</h3>
            <div class="text-caption text-slate-500">
              {{ availableUsersForGroup.length }} user belum menjadi anggota
            </div>
          </div>
          <v-btn
            size="x-small"
            variant="tonal"
            color="amber-darken-4"
            prepend-icon="mdi-account-multiple-plus-outline"
            class="text-none font-weight-bold rounded-lg"
            :disabled="!availableUsersForGroup.length"
            :loading="addMemberDialog.saving"
            @click="submitAddAllMembers"
          >
            Add All
          </v-btn>
        </div>

        <v-autocomplete
          v-model="addMemberDialog.memberIds"
          :items="availableUsersForGroup"
          item-title="label"
          item-value="id"
          :label="availableUsersForGroup.length ? 'Pilih User' : 'Semua user sudah menjadi anggota'"
          :disabled="!availableUsersForGroup.length"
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
            :disabled="!addMemberDialog.memberIds.length"
            :loading="addMemberDialog.saving"
            @click="submitAddMembers"
          >
            Simpan
          </v-btn>
        </div>
      </v-card>
    </v-dialog>

    <!-- DIALOG KELOLA ANGGOTA, SEARCH & KICK USER -->
    <v-dialog
      v-model="manageMembersDialog.show"
      max-width="520"
      scroll-strategy="none"
      teleport="body"
      z-index="4000"
    >
      <v-card class="rounded-2xl pa-5 elevation-4">
        <div class="d-flex justify-space-between align-center mb-3">
          <div>
            <h3 class="text-subtitle-1 font-weight-bold text-slate-900">Anggota Grup</h3>
            <div class="text-caption text-slate-500">
              {{ activeRoomMembers.length }} anggota aktif ·
              <span class="text-success font-weight-semibold">{{ activeRoomOnlineCount }} online</span>
            </div>
          </div>
          <v-btn icon="mdi-close" size="small" variant="text" @click="manageMembersDialog.show = false" />
        </div>

        <div class="d-flex align-center mb-3" style="gap: 8px;">
          <v-text-field
            v-model="memberSearch"
            prepend-inner-icon="mdi-magnify"
            placeholder="Cari nama, email, atau SP untuk kick..."
            variant="outlined"
            density="compact"
            hide-details
            clearable
            class="flex-grow-1"
          />
          <v-btn
            size="small"
            :variant="memberOnlineOnly ? 'flat' : 'tonal'"
            :color="memberOnlineOnly ? 'success' : 'slate'"
            prepend-icon="mdi-circle"
            class="text-none font-weight-bold rounded-lg flex-shrink-0"
            @click="memberOnlineOnly = !memberOnlineOnly"
          >
            Online ({{ activeRoomOnlineCount }})
          </v-btn>
        </div>

        <div v-if="!filteredRoomMembers.length" class="py-5 text-center text-caption text-slate-500">
          {{ memberSearch || memberOnlineOnly ? 'Tidak ada anggota yang cocok dengan filter.' : 'Data anggota belum tersedia.' }}
        </div>

        <div v-else class="member-manage-list">
          <div
            v-for="(member, idx) in filteredRoomMembers"
            :key="member?.memberKey ?? idx"
            class="member-manage-row"
            :class="{ 'is-online': member.isOnline }"
          >
            <div class="d-flex align-center min-w-0" style="gap: 10px;">
              <div class="avatar-wrap">
                <v-avatar size="34" :color="member.isOnline ? 'indigo-darken-2' : 'slate-300'" variant="flat">
                  <span class="text-xxs font-weight-bold text-white">
                    {{ initials(member.name || member.email) }}
                  </span>
                </v-avatar>
                <span class="online-dot sm" :class="{ 'is-online': member.isOnline }" />
              </div>

              <div class="min-w-0">
                <div class="d-flex align-center flex-wrap" style="gap: 5px;">
                  <span class="text-caption font-weight-bold text-slate-900 text-truncate">
                    {{ member.name || member.email || 'Anggota' }}
                  </span>
                  <v-chip
                    v-if="member.role === 'ADMIN'"
                    size="x-small"
                    color="indigo-darken-2"
                    variant="tonal"
                  >
                    ADMIN
                  </v-chip>
                  <span v-if="member.isOnline" class="online-pill">Online</span>
                </div>
                <div class="text-xxs text-slate-500 text-truncate">
                  {{ member.email }}
                  <span v-if="member.kode_spoint"> · {{ member.kode_spoint }}</span>
                </div>
              </div>
            </div>

            <v-btn
              v-if="activeRoom?.my_role === 'ADMIN' && member.memberKey !== String(currentUser?.id ?? '')"
              icon="mdi-account-remove-outline"
              size="small"
              variant="text"
              color="error"
              title="Keluarkan dari grup"
              :loading="manageMembersDialog.kickingId === member.memberKey"
              @click="kickMember(member.memberKey)"
            />
          </div>
        </div>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="toast.show" :color="toast.color" location="top right" timeout="3500" rounded="pill">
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
const apiBaseRaw = String((config.public as any)?.apiBase || 'http://localhost:8090').trim()
const socketOrigin = apiBaseRaw.replace(/\/api\/?$/, '')

const { setTotalUnread, playNotificationSound } = useChatUnread()

const rooms = ref<any[]>([])
const users = ref<any[]>([])
const onlineUserIds = ref<Set<string>>(new Set())
const activeRoomId = ref<string | null>(null)
const messages = ref<any[]>([])
const draftMessage = ref('')
const roomSearch = ref('')
const memberSearch = ref('')
const memberOnlineOnly = ref(false)
const loadingRooms = ref(false)
const loadingMessages = ref(false)
const sendingMessage = ref(false)
const checkingAccess = ref(true)
const canChats = ref(false)
const canCreateGroup = ref(false)
const messageScrollRef = ref<HTMLElement | null>(null)
const draftTextareaRef = ref<any>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const pendingImage = ref<File | null>(null)
const pendingImagePreview = ref<string | null>(null)
const typingByRoom = reactive<Record<string, Set<string>>>({})

const messageRefs = new Map<string, HTMLElement>()
const highlightedMessageId = ref<string | null>(null)

const selectedMentions = ref<Array<{ user_id: string; name: string }>>([])
const mentionAllDraft = ref(false)
const showMentionMenu = ref(false)
const mentionQuery = ref('')
const mentionTriggerStart = ref<number | null>(null)
const mentionSelectedIndex = ref(0)
const unreadMentionQueue = ref<string[]>([])
const mentionCursor = ref(0)
const consumingMention = ref(false)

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

const manageMembersDialog = reactive({
  show: false,
  kickingId: null as string | null
})

let socket: Socket | null = null
let typingTimer: ReturnType<typeof setTimeout> | null = null
let highlightTimer: ReturnType<typeof setTimeout> | null = null
let selectRoomSeq = 0

const normalizeIdList = (arr: any): string[] =>
  Array.isArray(arr) ? Array.from(new Set(arr.filter((v: any) => v != null).map(String))) : []

const roomMentionIds = (room: any): string[] => {
  if (!room) return []
  const ids = normalizeIdList(room.unread_mention_ids)
  if (ids.length) return ids
  if (room.first_unread_mention_id != null) return [String(room.first_unread_mention_id)]
  return []
}

const roomMentionCount = (room: any): number => {
  if (!room) return 0
  const idsCount = roomMentionIds(room).length
  const apiCount = Number(room.unread_mention_count) || 0
  return Math.max(idsCount, apiCount)
}

const activeRoom = computed(() => rooms.value.find((r) => r && r.id === activeRoomId.value) || null)

const activeRoomMembers = computed(() => {
  const raw = activeRoom.value?.members
  if (!Array.isArray(raw)) return []
  return raw
    .filter((m: any) => m && (m.user_id != null || m.id != null))
    .map((m: any) => {
      const memberKey = String(m.user_id ?? m.id)
      const isOnline =
        onlineUserIds.value.has(memberKey) ||
        (currentUser.value.id != null && memberKey === String(currentUser.value.id))
      return {
        ...m,
        memberKey,
        isOnline
      }
    })
})

const activeRoomMemberIds = computed(() =>
  new Set(activeRoomMembers.value.map((m: any) => String(m.memberKey)))
)

const availableUsersForGroup = computed(() => {
  const existingIds = activeRoomMemberIds.value
  const myId = currentUser.value.id != null ? String(currentUser.value.id) : null
  return users.value.filter((u) => {
    if (!u || u.id == null) return false
    const uid = String(u.id)
    if (myId && uid === myId) return false
    return !existingIds.has(uid)
  })
})

const activeRoomOnlineCount = computed(() =>
  activeRoomMembers.value.filter((m: any) => m.isOnline).length
)

const filteredRoomMembers = computed(() => {
  const q = memberSearch.value.trim().toLowerCase()
  return activeRoomMembers.value
    .filter((m: any) => {
      if (memberOnlineOnly.value && !m.isOnline) return false
      if (!q) return true
      const hay = `${m.name || ''} ${m.email || ''} ${m.kode_spoint || ''} ${m.role || ''}`.toLowerCase()
      return hay.includes(q)
    })
    .sort((a: any, b: any) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1
      if (a.role === 'ADMIN' && b.role !== 'ADMIN') return -1
      if (a.role !== 'ADMIN' && b.role === 'ADMIN') return 1
      return String(a.name || a.email || '').localeCompare(String(b.name || b.email || ''))
    })
})

const activeMentionCount = computed(() => {
  const room = activeRoom.value
  if (!room) return 0
  return Math.max(unreadMentionQueue.value.length, roomMentionCount(room))
})

const selectableUsers = computed(() =>
  users.value.filter((u) => u && String(u.id) !== String(currentUser.value.id))
)

const onlineCount = computed(() => onlineUserIds.value.size)

const isMine = (senderId: any) => Boolean(currentUser.value.id && String(senderId) === String(currentUser.value.id))

const isMessageMentionAll = (msg: any) =>
  Boolean(msg?.mention_all) || /(^|\s)@(all|everyone)\b/i.test(String(msg?.body || ''))

const isMessageMentionedMe = (msg: any) => {
  if (!msg || isMine(msg.sender_id)) return false
  if (Boolean(msg.is_mentioned_me) || isMessageMentionAll(msg)) return true
  const myId = currentUser.value.id
  if (!myId) return false
  const ids = normalizeIdList(msg.mentioned_user_ids)
  if (ids.includes(String(myId))) return true
  const myName = String(currentUser.value.name || '').trim()
  if (myName) {
    const re = new RegExp(`@${myName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$|[.,!?:;])`, 'i')
    if (re.test(String(msg.body || ''))) return true
  }
  return false
}

const initials = (text?: string | null) => {
  const parts = String(text || 'U').trim().split(/\s+/)
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'U'
}

const setMessageRef = (id: string, el: any) => {
  if (el) messageRefs.set(String(id), el as HTMLElement)
  else messageRefs.delete(String(id))
}

const getDirectPeer = (room: any) => {
  const members = room?.members || []
  return members.find((m: any) => m && String(m.user_id ?? m.id) !== String(currentUser.value.id)) || null
}

const isDirectPeerOnline = (room: any) => {
  const peer = getDirectPeer(room)
  if (!peer) return false
  return onlineUserIds.value.has(String(peer.user_id ?? peer.id))
}

const roomTitle = (room: any) => {
  if (!room) return 'Chat'
  if (room.room_type === 'GROUP') return room.name || 'Grup'
  const peer = getDirectPeer(room)
  return peer?.name || peer?.email || 'Pengguna'
}

const roomPreviewText = (room: any) => {
  const prefix = roomMentionCount(room) > 0 ? '[@Tag] ' : ''
  if (room?.last_message_body) return `${prefix}${room.last_message_body}`
  if (room?.last_message_type === 'image') {
    return `${prefix}[Gambar] ${room.last_message_attachment_name || 'screenshot.png'}`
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

// --- MENTION AUTOCOMPLETE & HIGHLIGHT ---
const mentionCandidates = computed(() => {
  const r = activeRoom.value
  if (!r || r.room_type !== 'GROUP') return []
  const q = mentionQuery.value.trim().toLowerCase()

  const list: Array<{ id: string; name: string; email?: string; isAll?: boolean }> = []

  if (!q || 'all'.startsWith(q) || 'everyone'.startsWith(q)) {
    list.push({ id: '__all__', name: 'all', isAll: true })
  }

  const members = (r.members || []).filter(
    (m: any) => m && String(m.user_id ?? m.id) !== String(currentUser.value.id)
  )

  for (const m of members) {
    const name = String(m.name || m.email || 'Anggota')
    const email = String(m.email || '')
    if (!q || name.toLowerCase().includes(q) || email.toLowerCase().includes(q)) {
      list.push({ id: String(m.user_id ?? m.id), name, email })
    }
  }

  return list.slice(0, 8)
})

const safeMentionCandidates = computed(() =>
  (mentionCandidates.value || []).filter((item) => Boolean(item && item.id))
)

const getTextareaElement = (): HTMLTextAreaElement | null => {
  const comp = draftTextareaRef.value
  if (!comp) return null
  if (comp instanceof HTMLTextAreaElement) return comp
  return comp.$el?.querySelector?.('textarea') || null
}

const syncMentionTrigger = () => {
  if (!activeRoom.value || activeRoom.value.room_type !== 'GROUP') {
    showMentionMenu.value = false
    return
  }
  const el = getTextareaElement()
  const caret = el?.selectionStart ?? draftMessage.value.length
  const textBeforeCaret = draftMessage.value.slice(0, caret)
  const match = textBeforeCaret.match(/(?:^|\s)@([^\s@]*)$/)

  if (match) {
    const query = match[1] || ''
    mentionTriggerStart.value = caret - query.length - 1
    mentionQuery.value = query
    mentionSelectedIndex.value = 0
    showMentionMenu.value = true
  } else {
    showMentionMenu.value = false
    mentionTriggerStart.value = null
  }
}

const applyMentionCandidate = (item: { id: string; name: string; isAll?: boolean }) => {
  if (!item) return
  const el = getTextareaElement()
  const caret = el?.selectionStart ?? draftMessage.value.length
  const start = mentionTriggerStart.value ?? Math.max(0, caret - mentionQuery.value.length - 1)

  const before = draftMessage.value.slice(0, start)
  const after = draftMessage.value.slice(caret)
  const token = item.isAll ? '@all ' : `@${item.name} `

  draftMessage.value = `${before}${token}${after}`

  if (item.isAll) {
    mentionAllDraft.value = true
  } else if (!selectedMentions.value.some((m) => m.user_id === item.id)) {
    selectedMentions.value.push({ user_id: item.id, name: item.name })
  }

  showMentionMenu.value = false
  mentionTriggerStart.value = null

  nextTick(() => {
    const target = getTextareaElement()
    if (target) {
      const nextPos = before.length + token.length
      target.focus()
      target.setSelectionRange(nextPos, nextPos)
    }
  })
}

const extractMentionedUserIdsFromBody = (body: string): string[] => {
  const lower = body.toLowerCase()
  const matched = new Set<string>()

  for (const m of selectedMentions.value) {
    const re = new RegExp(`@${m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$|[.,!?:;])`, 'i')
    if (re.test(body)) matched.add(String(m.user_id))
  }

  for (const member of activeRoomMembers.value) {
    if (member.memberKey === String(currentUser.value.id)) continue
    const name = String(member.name || '').trim()
    if (!name) continue
    const re = new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$|[.,!?:;])`, 'i')
    if (re.test(body) || lower.includes(`@${name.toLowerCase()}`)) {
      matched.add(member.memberKey)
    }
  }

  return Array.from(matched)
}

const parseBodySegments = (body?: string | null) => {
  const text = String(body || '')
  if (!text) return []

  const memberNames = (activeRoom.value?.members || [])
    .map((m: any) => String(m?.name || '').trim())
    .filter(Boolean)
    .sort((a: string, b: string) => b.length - a.length)

  const escapedNames = memberNames.map((n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const namePattern = escapedNames.length ? `|${escapedNames.join('|')}` : ''
  const regex = new RegExp(`(@(?:all|everyone${namePattern}))(?=\\s|$|[.,!?:;])`, 'gi')

  const parts: Array<{ text: string; isMention: boolean; isAll: boolean }> = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), isMention: false, isAll: false })
    }
    const token = match[0]
    parts.push({
      text: token,
      isMention: true,
      isAll: /^@(all|everyone)$/i.test(token)
    })
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), isMention: false, isAll: false })
  }

  return parts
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
    const count = activeRoomMembers.value.length
    const onlineInGroup = activeRoomOnlineCount.value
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
  const base = (rooms.value || []).filter((r) => Boolean(r && r.id))
  if (!q) return base
  return base.filter((r) => roomTitle(r).toLowerCase().includes(q))
})

const typingLabel = computed(() => {
  const rid = activeRoomId.value
  if (!rid || !typingByRoom[rid]?.size) return ''
  const ids = Array.from(typingByRoom[rid]).filter((id) => id !== currentUser.value.id)
  if (!ids.length) return ''
  const names = ids.map((id) => {
    const m = activeRoomMembers.value.find((x: any) => x.memberKey === String(id))
    return m?.name || m?.email || 'Seseorang'
  })
  return `${names.join(', ')} sedang mengetik...`
})

const isMessageReadByPeer = (msg: any) => {
  const r = activeRoom.value
  if (!r || !msg) return false
  const msgTime = new Date(msg.created_at).getTime()
  const peers = activeRoomMembers.value.filter((m: any) => m.memberKey !== String(currentUser.value.id))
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
  const sum = (rooms.value || []).reduce((acc, r) => acc + (r ? Number(r.unread_count) || 0 : 0), 0)
  setTotalUnread(sum)
}

const scrollToBottom = async () => {
  await nextTick()
  if (messageScrollRef.value) {
    messageScrollRef.value.scrollTop = messageScrollRef.value.scrollHeight
  }
}

const fetchUnreadMentionIdsForRoom = async (roomId: string): Promise<string[]> => {
  const res: any = await $api(`/chat/rooms/${roomId}/unread-mentions`, { method: 'GET' }).catch(() => null)
  const raw = res?.data
  if (!Array.isArray(raw)) return []
  return normalizeIdList(raw)
}

const jumpToMention = async (messageId?: string | null) => {
  if (!messageId || !activeRoomId.value) return
  const targetId = String(messageId)

  if (!messages.value.some((m) => m && String(m.id) === targetId)) {
    loadingMessages.value = true
    try {
      const res: any = await $api(
        `/chat/rooms/${activeRoomId.value}/messages?around_message_id=${encodeURIComponent(targetId)}&limit=50`,
        { method: 'GET' }
      )
      messages.value = Array.isArray(res?.data) ? res.data.filter((m: any) => m && m.id != null) : []
    } finally {
      loadingMessages.value = false
    }
  }

  await nextTick()
  const el = messageRefs.get(targetId)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    highlightedMessageId.value = targetId
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      highlightedMessageId.value = null
    }, 2600)
  }
}

const consumeMentionId = async (messageId: string) => {
  const room = activeRoom.value
  if (!room || consumingMention.value) return
  consumingMention.value = true

  try {
    const targetId = String(messageId)
    const res: any = await $api(`/chat/rooms/${room.id}/mentions/${encodeURIComponent(targetId)}/read`, {
      method: 'POST'
    }).catch(() => null)

    if (res?.data && Array.isArray(res.data.unread_mention_ids)) {
      const remaining = normalizeIdList(res.data.unread_mention_ids)
      unreadMentionQueue.value = remaining
      mentionCursor.value = 0
      room.unread_mention_ids = remaining
      room.unread_mention_count = remaining.length
      room.first_unread_mention_id = remaining[0] || null
    } else {
      const remaining = unreadMentionQueue.value.filter((id) => String(id) !== targetId)
      unreadMentionQueue.value = remaining
      mentionCursor.value = 0
      room.unread_mention_ids = remaining
      room.unread_mention_count = remaining.length
      room.first_unread_mention_id = remaining[0] || null
    }

    if (unreadMentionQueue.value.length === 0) {
      room.unread_mention_count = 0
      room.unread_mention_ids = []
      room.first_unread_mention_id = null
      room.unread_count = 0
      await $api(`/chat/rooms/${room.id}/read`, { method: 'POST' }).catch(() => null)
    }

    syncGlobalUnread()
  } finally {
    consumingMention.value = false
  }
}

const openRoomAtMention = async (room: any) => {
  if (!room) return
  const ids = roomMentionIds(room).length
    ? roomMentionIds(room)
    : await fetchUnreadMentionIdsForRoom(room.id)
  const targetId = ids[0] || (room?.first_unread_mention_id ? String(room.first_unread_mention_id) : null)
  await selectRoom(room.id, { mentionIds: ids })
  if (targetId) {
    await jumpToMention(targetId)
    await consumeMentionId(targetId)
  }
}

const cycleNextMention = async () => {
  const room = activeRoom.value
  if (!room) return

  if (!unreadMentionQueue.value.length) {
    const fetched = roomMentionIds(room).length
      ? roomMentionIds(room)
      : await fetchUnreadMentionIdsForRoom(room.id)
    if (fetched.length) {
      unreadMentionQueue.value = fetched
      mentionCursor.value = 0
    }
  }

  if (!unreadMentionQueue.value.length) {
    room.unread_mention_count = 0
    room.unread_mention_ids = []
    room.first_unread_mention_id = null
    return
  }

  const msgId = unreadMentionQueue.value[mentionCursor.value % unreadMentionQueue.value.length]
  await jumpToMention(msgId)
  await consumeMentionId(msgId)
}

const loadCurrentUser = () => {
  if (!import.meta.client) return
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
    users.value = raw
      .filter((u: any) => u && u.id != null)
      .map((u: any) => {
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
    rooms.value = (roomsRes?.data || [])
      .filter((r: any) => r && r.id != null)
      .map((r: any) => {
        const ids = normalizeIdList(r.unread_mention_ids)
        const count = Math.max(ids.length, Number(r.unread_mention_count) || 0)
        return {
          ...r,
          members: Array.isArray(r.members) ? r.members.filter(Boolean) : [],
          unread_mention_ids: ids,
          unread_mention_count: count,
          first_unread_mention_id: r.first_unread_mention_id ?? ids[0] ?? null
        }
      })
    onlineUserIds.value = new Set((onlineRes?.data || []).filter((id: any) => id != null).map(String))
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

const selectRoom = async (
  roomId: string,
  opts: { mentionIds?: string[] } = {}
) => {
  const seq = ++selectRoomSeq
  const targetRoom = rooms.value.find((r) => r && r.id === roomId)
  activeRoomId.value = roomId
  showMentionMenu.value = false
  selectedMentions.value = []
  mentionAllDraft.value = false
  loadingMessages.value = true

  const fetchedIds = Array.isArray(opts.mentionIds) && opts.mentionIds.length
    ? normalizeIdList(opts.mentionIds)
    : await fetchUnreadMentionIdsForRoom(roomId)

  if (seq !== selectRoomSeq) return

  const mergedIds = Array.from(new Set([...roomMentionIds(targetRoom), ...fetchedIds]))
  unreadMentionQueue.value = mergedIds
  mentionCursor.value = 0

  if (targetRoom) {
    targetRoom.unread_mention_ids = mergedIds
    targetRoom.unread_mention_count = Math.max(mergedIds.length, Number(targetRoom.unread_mention_count) || 0)
    if (!targetRoom.first_unread_mention_id && mergedIds.length) {
      targetRoom.first_unread_mention_id = mergedIds[0]
    }
  }

  try {
    const res: any = await $api(`/chat/rooms/${roomId}/messages`, { method: 'GET' })
    if (seq !== selectRoomSeq) return

    messages.value = Array.isArray(res?.data) ? res.data.filter((m: any) => m && m.id != null) : []
    await scrollToBottom()

    if (mergedIds.length === 0 && roomMentionCount(targetRoom) === 0) {
      await $api(`/chat/rooms/${roomId}/read`, { method: 'POST' }).catch(() => null)
      if (targetRoom) {
        targetRoom.unread_count = 0
      }
    }
    syncGlobalUnread()
  } catch (err: any) {
    if (seq === selectRoomSeq) {
      notify(err?.data?.message || 'Gagal memuat pesan', 'error')
    }
  } finally {
    if (seq === selectRoomSeq) {
      loadingMessages.value = false
    }
  }
}

const sendMessage = async () => {
  const body = draftMessage.value.trim()
  const file = pendingImage.value
  if ((!body && !file) || !activeRoomId.value || !canChats.value) return

  const isAll = mentionAllDraft.value || /(^|\s)@(all|everyone)\b/i.test(body)
  const roomMembers = activeRoomMembers.value
  const mentionedUserIds = isAll
    ? roomMembers
        .map((m: any) => m.memberKey)
        .filter((uid: string) => uid !== String(currentUser.value.id))
    : extractMentionedUserIdsFromBody(body)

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
        ...attachmentPayload,
        mention_all: isAll,
        mentions: selectedMentions.value,
        mentioned_user_ids: mentionedUserIds
      }
    })

    draftMessage.value = ''
    selectedMentions.value = []
    mentionAllDraft.value = false
    showMentionMenu.value = false
    clearPendingImage()
    socket?.emit('chat:typing', { roomId: activeRoomId.value, isTyping: false })
  } catch (err: any) {
    notify(err?.data?.message || err?.message || 'Gagal mengirim pesan', 'error')
  } finally {
    sendingMessage.value = false
  }
}

const handleDraftInput = () => {
  syncMentionTrigger()
  emitTyping()
}

const handleKeydown = (e: KeyboardEvent) => {
  if (showMentionMenu.value && safeMentionCandidates.value.length) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      mentionSelectedIndex.value = (mentionSelectedIndex.value + 1) % safeMentionCandidates.value.length
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      mentionSelectedIndex.value =
        (mentionSelectedIndex.value - 1 + safeMentionCandidates.value.length) % safeMentionCandidates.value.length
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      applyMentionCandidate(safeMentionCandidates.value[mentionSelectedIndex.value])
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      showMentionMenu.value = false
      return
    }
  }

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

const openAddMemberDialog = async () => {
  manageMembersDialog.show = false
  addMemberDialog.memberIds = []
  await fetchUsers()
  addMemberDialog.show = true
}

const openManageMembersDialog = async () => {
  if (!activeRoom.value) return
  newChatDialog.show = false
  addMemberDialog.show = false
  manageMembersDialog.kickingId = null
  memberSearch.value = ''
  memberOnlineOnly.value = false
  await $api('/chat/online', { method: 'GET' })
    .then((res: any) => {
      onlineUserIds.value = new Set((res?.data || []).filter((id: any) => id != null).map(String))
    })
    .catch(() => null)
  manageMembersDialog.show = false
  await nextTick()
  manageMembersDialog.show = true
}

const submitAddMembers = async () => {
  const allowedIds = new Set(availableUsersForGroup.value.map((u) => String(u.id)))
  const cleanIds = addMemberDialog.memberIds.map(String).filter((id) => allowedIds.has(id))
  if (!activeRoomId.value || !cleanIds.length) {
    return notify('Pilih minimal 1 user yang belum menjadi anggota', 'warning')
  }
  addMemberDialog.saving = true
  try {
    await $api(`/chat/rooms/${activeRoomId.value}/members`, {
      method: 'POST',
      body: { member_ids: cleanIds }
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

const submitAddAllMembers = async () => {
  const ids = availableUsersForGroup.value.map((u) => String(u.id))
  if (!activeRoomId.value || !ids.length) {
    return notify('Semua user sudah menjadi anggota grup', 'info')
  }
  addMemberDialog.saving = true
  try {
    await $api(`/chat/rooms/${activeRoomId.value}/members`, {
      method: 'POST',
      body: { member_ids: ids }
    })
    addMemberDialog.show = false
    notify(`${ids.length} user berhasil ditambahkan ke grup`)
    await fetchRooms()
  } catch (err: any) {
    notify(err?.data?.message || 'Gagal menambah semua anggota', 'error')
  } finally {
    addMemberDialog.saving = false
  }
}

const kickMember = async (targetUserId: string) => {
  const roomId = activeRoomId.value
  if (!roomId || !targetUserId) return
  manageMembersDialog.kickingId = String(targetUserId)
  try {
    await $api(`/chat/rooms/${roomId}/members/${encodeURIComponent(String(targetUserId))}`, {
      method: 'DELETE'
    })
    const room = rooms.value.find((r) => r && r.id === roomId)
    if (room && Array.isArray(room.members)) {
      room.members = room.members.filter(
        (m: any) => m && String(m.user_id ?? m.id) !== String(targetUserId)
      )
    }
    notify('Anggota berhasil dikeluarkan dari grup')
    await fetchRooms()
  } catch (err: any) {
    notify(err?.data?.message || err?.message || 'Gagal mengeluarkan anggota', 'error')
  } finally {
    manageMembersDialog.kickingId = null
  }
}

const resolveSocketTarget = () => {
  const explicitSocketUrl = String((config.public as any)?.socketUrl || '').trim()
  if (/^https?:\/\//i.test(explicitSocketUrl)) {
    return explicitSocketUrl.replace(/\/+$/, '')
  }

  if (/^https?:\/\//i.test(apiBaseRaw)) {
    return apiBaseRaw.replace(/\/api\/?$/, '')
  }

  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.protocol}//${window.location.hostname}:8090`
  }

  return 'http://127.0.0.1:8090'
}

const initSocket = () => {
  if (!import.meta.client) return

  if (socket) {
    socket.removeAllListeners()
    socket.disconnect()
    socket = null
  }

  const token =
    localStorage.getItem('auth_token') ||
    localStorage.getItem('access_token') ||
    localStorage.getItem('token') ||
    ''

  const target = resolveSocketTarget()

  socket = io(target, {
    path: '/socket.io/',
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    auth: token ? { token } : undefined
  })

  socket.on('connect', () => {
    if (currentUser.value.id) {
      socket?.emit('auth:identify', { user_id: currentUser.value.id })
    }
    socket?.emit('chat:join_rooms')
  })

  socket.on('connect_error', (err) => {
    console.warn('[chat-socket] connect_error:', err?.message || err)
  })

  socket.on('presence:snapshot', (ids: string[]) => {
    onlineUserIds.value = new Set((ids || []).filter((id) => id != null).map(String))
  })

  socket.on('user:status', ({ user_id, online }: { user_id: string; online: boolean }) => {
    if (user_id == null) return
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

  socket.on('room:kicked', async ({ room_id }: any) => {
    socket?.emit('chat:leave_room', { room_id })
    rooms.value = rooms.value.filter((r) => r && r.id !== room_id)
    if (activeRoomId.value === room_id) {
      manageMembersDialog.show = false
      activeRoomId.value = rooms.value[0]?.id || null
      messages.value = []
      if (activeRoomId.value) {
        await selectRoom(activeRoomId.value)
      }
    }
    syncGlobalUnread()
    notify('Anda dikeluarkan dari grup chat', 'warning')
  })

  socket.on('room:read', ({ room_id, user_id, last_read_at }: any) => {
    const room = rooms.value.find((r) => r && r.id === room_id)
    if (!room) return
    const member = (room.members || []).find((m: any) => m && String(m.user_id ?? m.id) === String(user_id))
    if (member) member.last_read_at = last_read_at
  })

  socket.on('chat:typing', ({ room_id, user_id, is_typing }: any) => {
    if (!room_id || user_id == null) return
    if (!typingByRoom[room_id]) typingByRoom[room_id] = new Set()
    if (is_typing) typingByRoom[room_id].add(String(user_id))
    else typingByRoom[room_id].delete(String(user_id))
  })

  socket.on('mention:read', (payload: any) => {
    if (!payload?.room_id) return
    const room = rooms.value.find((r) => r && r.id === payload.room_id)
    const ids = normalizeIdList(payload.unread_mention_ids)
    if (room) {
      room.unread_mention_ids = ids
      room.unread_mention_count = Number(payload.unread_mention_count ?? ids.length)
      room.first_unread_mention_id = payload.first_unread_mention_id ?? ids[0] ?? null
    }
    if (payload.room_id === activeRoomId.value) {
      unreadMentionQueue.value = ids
      mentionCursor.value = 0
    }
    syncGlobalUnread()
  })

  socket.on('mention:new', (payload: any) => {
    if (!payload?.room_id || String(payload.sender_id) === String(currentUser.value.id)) return
    const room = rooms.value.find((r) => r && r.id === payload.room_id)
    const msgId = payload.message_id != null ? String(payload.message_id) : ''

    if (room) {
      const existingIds = roomMentionIds(room)
      if (msgId && !existingIds.includes(msgId)) {
        room.unread_mention_ids = [...existingIds, msgId]
      }
      room.unread_mention_count = Math.max(
        room.unread_mention_ids.length,
        (Number(room.unread_mention_count) || 0) + 1
      )
      if (!room.first_unread_mention_id) {
        room.first_unread_mention_id = msgId || null
      }
    }

    if (payload.room_id === activeRoomId.value && msgId) {
      if (!unreadMentionQueue.value.includes(msgId)) {
        unreadMentionQueue.value = [...unreadMentionQueue.value, msgId]
      }
    } else if (room) {
      const label = payload.mention_all ? '@all' : 'Anda'
      notify(`${payload.sender_name || 'Seseorang'} men-tag ${label} di ${roomTitle(room)}`)
    }
  })

  socket.on('message:new', async (msg: any) => {
    if (!msg || msg.id == null) return
    const room = rooms.value.find((r) => r && r.id === msg.room_id)
    const mentionedMe = isMessageMentionedMe(msg)
    const msgId = String(msg.id)

    if (room) {
      room.last_message_body = msg.body
      room.last_message_type = msg.message_type
      room.last_message_attachment_name = msg.attachment_name
      room.last_message_at = msg.created_at
      rooms.value = [
        room,
        ...rooms.value.filter((r) => r && r.id !== room.id)
      ]
    } else {
      await fetchRooms()
    }

    if (msg.room_id === activeRoomId.value) {
      const enrichedMsg = { ...msg, is_mentioned_me: mentionedMe || Boolean(msg.is_mentioned_me) }
      if (!messages.value.some((m) => m && m.id === msg.id)) {
        messages.value.push(enrichedMsg)
        await scrollToBottom()
      }
      if (!isMine(msg.sender_id)) {
        if (document.hidden) playNotificationSound()
        if (mentionedMe) {
          if (!unreadMentionQueue.value.includes(msgId)) {
            unreadMentionQueue.value = [...unreadMentionQueue.value, msgId]
          }
          if (room) {
            const ids = Array.from(new Set([...roomMentionIds(room), msgId]))
            room.unread_mention_ids = ids
            room.unread_mention_count = Math.max(ids.length, Number(room.unread_mention_count) || 0)
            room.first_unread_mention_id = room.first_unread_mention_id || msgId
          }
        } else if (unreadMentionQueue.value.length === 0 && roomMentionCount(room) === 0) {
          await $api(`/chat/rooms/${msg.room_id}/read`, { method: 'POST' }).catch(() => null)
          if (room) room.unread_count = 0
        }
      }
    } else if (room && !isMine(msg.sender_id)) {
      room.unread_count = (room.unread_count || 0) + 1
      if (mentionedMe) {
        const ids = Array.from(new Set([...roomMentionIds(room), msgId]))
        room.unread_mention_ids = ids
        room.unread_mention_count = Math.max(ids.length, Number(room.unread_mention_count) || 0)
        room.first_unread_mention_id = room.first_unread_mention_id || msgId
      }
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
  if (highlightTimer) clearTimeout(highlightTimer)
  clearPendingImage()
  socket?.removeAllListeners()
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

.room-item.has-unread-mention:not(.is-active) {
  background: #fffbeb;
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

.online-dot.sm {
  width: 9px;
  height: 9px;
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

.mention-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  background: #fef3c7;
  color: #92400e;
  border: 1px solid #fcd34d;
  cursor: pointer;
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
  gap: 10px;
}

.mention-fab {
  position: absolute;
  right: 20px;
  bottom: 84px;
  z-index: 15;
}

.message-row {
  display: flex;
  justify-content: flex-start;
  border-radius: 14px;
  transition: background-color 0.35s ease;
}

.message-row.is-mine {
  justify-content: flex-end;
}

.message-row.is-highlighted {
  background: #fef08a80;
  padding: 2px;
}

.message-bubble {
  max-width: min(74%, 560px);
  padding: 9px 13px;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.message-bubble.is-mentioned-me {
  background: #fffbeb;
  border-color: #f59e0b;
}

.message-row.is-mine .message-bubble {
  background: #e0e7ff;
  border-color: #c7d2fe;
}

.sender-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 3px;
}

.sender-name {
  font-size: 11px;
  font-weight: 700;
  color: #3730a3;
  line-height: 1.2;
}

.mention-tag-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  line-height: 1.35;
}

.mention-tag-pill.is-all {
  background: #fde68a;
  color: #78350f;
}

.mention-highlight {
  font-weight: 700;
  color: #1d4ed8;
  background: #dbeafe;
  padding: 0 4px;
  border-radius: 5px;
}

.mention-highlight.is-all {
  color: #92400e;
  background: #fef3c7;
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

.mention-popover {
  position: absolute;
  left: 52px;
  bottom: calc(100% + 6px);
  width: min(340px, calc(100% - 76px));
  max-height: 260px;
  overflow-y: auto;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  z-index: 20;
  padding: 4px;
}

.mention-popover-header {
  padding: 6px 10px;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  border-bottom: 1px solid #f1f5f9;
}

.mention-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  text-align: left;
}

.mention-option:hover,
.mention-option.is-selected {
  background: #eef2ff;
}

.mention-option-avatar {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: #e0e7ff;
  color: #3730a3;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.mention-option-avatar.is-all {
  background: #fef3c7;
  color: #92400e;
  font-size: 13px;
}

.member-manage-list {
  max-height: 360px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.member-manage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid #f1f5f9;
  background: #f8fafc;
}

.member-manage-row.is-online {
  border-color: #bbf7d0;
  background: #f0fdf4;
}

.online-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: #dcfce7;
  color: #15803d;
}

.text-xxs {
  font-size: 10.5px;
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