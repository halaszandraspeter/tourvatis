import { ListRow, PageHeader } from "@/components/page-header";

const ITEMS = [
  { href: "/emberek", title: "Emberek", meta: "Tagok, stáb, lakcímek" },
  { href: "/helyszinek", title: "Helyszínek", meta: "Cím, parkolás, kapcsolattartó" },
  { href: "/sablonok", title: "Sablonok", meta: "A koncertnap lépései és időtartamai" },
  { href: "/naplo", title: "Napló", meta: "Ki mit változtatott" },
  { href: "/beallitasok", title: "Beállítások", meta: "Próbaterem, ráhagyások" },
];

export default function MorePage() {
  return (
    <>
      <PageHeader title="Több" />
      <div className="flex flex-col gap-2">
        {ITEMS.map((i) => (
          <ListRow key={i.href} {...i} />
        ))}
      </div>
    </>
  );
}
