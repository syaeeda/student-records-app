<script setup> 
import { ref, onMounted, computed } from 'vue' 
import StudentForm from './components/StudentForm.vue' 
import StudentList from './components/StudentList.vue' 
import FacultyStats from './components/FacultyStats.vue'
import {
    getStudents, createStudent, updateStudent, patchStudent, deleteStudent 
} from './api/studentApi.js' 
  
const students        = ref([]) 
const editingStudent  = ref(null) 
const loading         = ref(false) 
const errorMsg        = ref('') 
const serverErrors    = ref({})
const currentPage     = ref(1) 
const pageSize        = ref(10) 
const totalRecords    = ref(0) 
const statsRefreshKey = ref(0)
  
const totalPages = computed(() => Math.ceil(totalRecords.value / pageSize.value))
  
async function load() { 
  loading.value = true 
  errorMsg.value = '' 
  try { 
    const response = await getStudents({ page: currentPage.value, size: pageSize.value })
    students.value = response.data.data
    totalRecords.value = response.data.total
  } catch (e) { 
    errorMsg.value = 'Failed to load students. Is the API running on :3000?' 
  } finally { 
    loading.value = false 
  } 
} 
  
async function handleSave(payload) { 
  try {
    serverErrors.value = {}
    if (editingStudent.value) { 
      await updateStudent(editingStudent.value.id, payload) 
      editingStudent.value = null 
    } else { 
      await createStudent(payload) 
    } 
    currentPage.value = 1
    await load() 
    statsRefreshKey.value++
  } catch (e) {
    if (e.response?.status === 400 && e.response?.data?.errors) {
      serverErrors.value = e.response.data.errors
      errorMsg.value = 'Please fix the validation errors below.'
    } else if (e.response?.status === 409 && e.response?.data?.errors) {
      serverErrors.value = e.response.data.errors
      errorMsg.value = 'This record already exists.'
    } else {
      errorMsg.value = 'Save failed. Check the console for details.'
    }
  } 
} 
  
function handleEdit(s)   { 
  editingStudent.value = { ...s }
  serverErrors.value = {}
} 
function handleCancel()  { 
  editingStudent.value = null
  serverErrors.value = {}
} 
  
async function handleDelete(id) { 
  if (!confirm('Delete this student? This cannot be undone.')) return 
  try { 
    await deleteStudent(id) 
    currentPage.value = 1
    await load() 
  } catch { 
    errorMsg.value = 'Delete failed.' 
  } 
}
  statsRefreshKey.value++

async function handleToggleActive(student) {
  const originalActive = student.active
  const newActive = !originalActive
  
  // Optimistic update: flip the badge immediately
  student.active = newActive
  
  try {
    await patchStudent(student.id, { active: newActive })
  } catch (e) {
    // Rollback on failure
    student.active = originalActive
    errorMsg.value = 'Failed to update status. Changes rolled back.'
  }
}

function goToPage(page) {
  if (page >= 1 && page <= totalPages.value) {
    currentPage.value = page
    load()
  }
}

function nextPage() {
  goToPage(currentPage.value + 1)
}

function prevPage() {
  goToPage(currentPage.value - 1)
}
  
onMounted(load) 
</script> 
  
<template> 
  <header> 
    <h1>Student Records Manager</h1> 
  <p class="subtitle">Vue 3 · Axios · Express · MySQL</p> 
  </header> 
  
  <main> 
    <p v-if="loading" class="loading">Loading…</p> 
    <p v-if="errorMsg" class="error">{{ errorMsg }}</p> 
  
    <StudentForm 
      :editingStudent="editingStudent"
      :serverErrors="serverErrors" 
      @save="handleSave" 
      @cancel="handleCancel" /> 
  
    <StudentList 
      :students="students" 
      @edit="handleEdit" 
      @delete="handleDelete"
      @toggle-active="handleToggleActive" />

    <FacultyStats :refreshKey="statsRefreshKey" />

    <!-- Pagination Controls -->
    <div v-if="totalRecords > 0" class="pagination">
      <button :disabled="currentPage === 1" @click="prevPage">← Previous</button>
      <span class="page-info">Page {{ currentPage }} of {{ totalPages }} ({{ totalRecords }} total)</span>
      <button :disabled="currentPage === totalPages" @click="nextPage">Next →</button>
    </div>
  </main> 
</template> 