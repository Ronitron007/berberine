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

import { node } from "../program/entries.ts";
import { useRowKeys } from "../program/row-keys.ts";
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
  get rows() { return z.array(z.array(z.union([z.string(), z.number(), z.boolean(), node()]))); },
});

const isElement = (cell: unknown) => typeof cell === "object" && cell !== null && (cell as { type?: unknown }).type === "element";

export const Table = defineComponent({
  name: "Table",
  props: TableSchema,
  description: "Data table. rows: one array of cells for each row, in the order of the columns. A cell is a value or a Node, such as a Badge.",
  component: ({ props, renderNode }) => {
    const columns = (props.columns as unknown[]).map((c) => {
      const colProps = (c as { props?: { header?: unknown; type?: unknown } } | null)?.props;
      return { header: cellText(colProps?.header), type: colProps?.type === "number" ? "number" : "string" };
    });
    const rows = props.rows as unknown[][];
    const keys = useRowKeys(rows.map((row) => row.map((cell) => isElement(cell) ? "" : cellText(cell)).join("\n")));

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
              <TableRow key={keys[ri]}>
                {columns.map((col, ci) => (
                  <TableCell
                    key={ci}
                    className={col.type === "number" ? "text-right tabular-nums" : ""}
                  >
                    {isElement(row[ci]) ? renderNode(row[ci]) : cellText(row[ci])}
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
