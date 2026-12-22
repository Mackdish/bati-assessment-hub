import {
  Area,
  AreaChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from "recharts";
import { activityData } from "@/features/bati/demo";
const colors = [
  "var(--chart-blue)",
  "var(--chart-teal)",
  "var(--chart-light)",
  "var(--chart-gold)",
  "var(--chart-muted)",
];
export function ActivityChart({ period = "6" }: { period?: string }) {
  const data = period === "3" ? activityData.slice(-3) : activityData;
  return (
    <div className="chart-container">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
          <defs>
            <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity={0.07} />
              <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity={0.07} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} dy={8} />
          <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12 }} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              borderColor: "var(--border)",
              fontSize: 12,
              borderRadius: 3,
            }}
          />
          <Area
            type="monotone"
            dataKey="started"
            name="Active assessments"
            stroke="var(--chart-blue)"
            strokeWidth={2}
            fill="url(#activityFill)"
          />
          <Area
            type="monotone"
            dataKey="completed"
            name="Completed assessments"
            stroke="var(--chart-teal)"
            strokeWidth={2}
            fill="transparent"
            strokeDasharray="4 4"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function SectorChart() {
  return (
    <div className="sector-body">
      <div className="donut-container">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={[
                { name: "Banking", value: 1 },
                { name: "Payment Services", value: 1 },
                { name: "Digital Credit", value: 1 },
                { name: "Microfinance", value: 1 },
                { name: "FinTech", value: 1 },
              ]}
              dataKey="value"
              innerRadius="65%"
              outerRadius="85%"
              paddingAngle={3}
              stroke="none"
              startAngle={90}
              endAngle={-270}
            >
              {colors.map((color) => (
                <Cell key={color} fill={color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                background: "var(--card)",
                borderColor: "var(--border)",
                fontSize: 11,
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>5</strong>
          <small>Organisations</small>
        </div>
      </div>
      <div className="sector-legend">
        {["Banking", "Payment Services", "Digital Credit", "Microfinance", "FinTech"].map(
          (sector, index) => (
            <div key={sector}>
              <i className={`legend-dot ${["", "teal", "light", "gold", "muted"][index] ?? ""}`} />
              <span>{sector}</span>
              <strong>20%</strong>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
export function ScoreChart() {
  return (
    <div className="chart-container">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[
            { name: "CES", score: 78 },
            { name: "EAS", score: 82 },
            { name: "OAS", score: 72 },
          ]}
          margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 4" />
          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
          <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
          <Tooltip
            contentStyle={{ background: "var(--card)", borderColor: "var(--border)", fontSize: 11 }}
          />
          <Bar
            dataKey="score"
            name="Illustrative score"
            fill="var(--chart-teal)"
            radius={[4, 4, 0, 0]}
            barSize={40}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
