import {
  BarController, BarElement, CategoryScale, Chart, Legend, LineController,
  LineElement, LinearScale, PointElement, Tooltip,
} from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip);

const compact = new Intl.NumberFormat('th-TH', { notation: 'compact', maximumFractionDigits: 1 });
const font = { family: 'system-ui, Leelawadee UI, sans-serif', size: 11 };
const background = {
  id: 'whiteBackground',
  beforeDraw(chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  },
};

export function drawChart(canvas, type, groups, title, color) {
  const isBar = type === 'bar';
  return new Chart(canvas, {
    type,
    plugins: [background],
    data: {
      labels: groups.map(group => group.label),
      datasets: [{
        label: title,
        data: groups.map(group => group.value),
        backgroundColor: color,
        borderColor: color,
        borderRadius: 5,
        borderSkipped: false,
        borderWidth: isBar ? 0 : 2,
        maxBarThickness: 32,
        pointRadius: 4,
        pointBackgroundColor: '#fff',
        fill: false,
        tension: .22,
      }],
    },
    options: {
      animation: false,
      maintainAspectRatio: false,
      font,
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: '#183b2e', padding: 10 },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#4d6257', maxRotation: 35, font } },
        y: {
          beginAtZero: true,
          border: { display: false },
          grid: { color: '#edf1ee' },
          ticks: { color: '#617569', maxTicksLimit: 6, font, callback: value => compact.format(value) },
        },
      },
    },
  });
}

