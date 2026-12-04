import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { displayDate, slots, type Reading } from './readings';

export default function MonthlyChart({
  readings,
}: {
  readings: Omit<Reading, 'id'>[];
}) {
  return (
    <figure style={{ margin: '1.5rem 0 0', minWidth: 0 }}>
      <figcaption>
        <strong>Monthly glucose readings</strong> · mg/dL
      </figcaption>
      <ResponsiveContainer width="100%" height={280} minWidth={0}>
        <LineChart
          data={readings}
          margin={{ top: 16, right: 12, bottom: 8, left: 0 }}
        >
          <CartesianGrid vertical={false} stroke="#d8e4e1" />
          <XAxis
            dataKey="readingDate"
            tickFormatter={(date: string) => date.slice(-2)}
            minTickGap={24}
            padding={{ left: 12, right: 12 }}
          />
          <YAxis width={40} allowDecimals={false} />
          <Tooltip
            labelFormatter={(date, entries) => {
              const reading: Reading | undefined = entries[0]?.payload;
              return (
                reading &&
                `${displayDate(String(date))} · ${slots[reading.timeSlot]}`
              );
            }}
          />
          <Line
            dataKey="glucoseValue"
            name="Glucose"
            unit=" mg/dL"
            stroke="#10685d"
            strokeWidth={2}
            dot={{ r: 4 }}
            activeDot={{ r: 6 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
