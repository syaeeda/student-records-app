<script setup>
import { ref, onMounted, watch } from 'vue'
import { getStudentStats } from '../api/studentApi.js'
import { Chart, ArcElement, Tooltip, Legend } from 'chart.js'
import { Doughnut } from 'vue-chartjs'

Chart.register(ArcElement, Tooltip, Legend)

const props = defineProps({ refreshKey: { type: Number, default: 0 } })
const stats = ref([])
const loading = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const { data } = await getStudentStats()
    stats.value = data
  } catch (e) {
    error.value = 'Failed to load stats.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(() => props.refreshKey, load)

const chartData = () => {
  const labels = stats.value.map(s => s.faculty)
  const data = stats.value.map(s => Number(s.total))
  return {
    labels,
    datasets: [
      {
        label: 'Students per faculty',
        data,
        backgroundColor: [
          '#60a5fa', '#34d399', '#f472b6', '#f59e0b', '#a78bfa', '#f97316'
        ]
      }
    ]
  }
}

</script>

<template>
  <div class="student-form">
    <h3>Faculty Statistics</h3>
    <p v-if="loading" class="loading">Loading stats…</p>
    <p v-if="error" class="error">{{ error }}</p>
    <Doughnut v-if="!loading && stats.length" :data="chartData()" />
    <div v-else-if="!loading && !stats.length" class="empty">No data</div>
  </div>
</template>
