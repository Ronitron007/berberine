"use client";

import {
  Table as ShadcnTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table.tsx";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { cellText } from "./helpers.ts";

const ColSchema = z.object({
  header: z.string(),
  type: z.enum(["string", "number", "boolean"]).optional(),
});

export const Col = defineComponent({
  name: "Col",
  props: ColSchema,
  description: "Column of a Table.",
  component: () => null,
});

const TableSchema = z.object({
  columns: z.array(Col.ref),
  rows: z.array(z.array(z.any())),
});

export const Table = defineComponent({
  name: "Table",
  props: TableSchema,
  description: "Data table. rows: one array of values for each row, in the order of the columns.",
  component: ({ props }) => {
    // Each column is a Col element node; its props hold header and type.
    const columns = (props.columns as unknown[]).map((c) => {
      const colProps = (c as { props?: { header?: unknown; type?: unknown } } | null)?.props;
      return { header: cellText(colProps?.header), type: colProps?.type === "number" ? "number" : "string" };
    });
    const rows = props.rows as unknown[][];

    return (
      <div className="rounded-md border">
        <ShadcnTable>
          <TableHeader>
            <TableRow>
              {columns.map((col, i) => (
                <TableHead key={i} className={col.type === "number" ? "text-right" : ""}>
                  {col.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, ri) => (
              <TableRow key={ri}>
                {columns.map((col, ci) => (
                  <TableCell
                    key={ci}
                    className={col.type === "number" ? "text-right tabular-nums" : ""}
                  >
                    {cellText(row[ci])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </ShadcnTable>
      </div>
    );
  },
});
