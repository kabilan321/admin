import { Photo, Plus, Trash } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  IconButton,
  Input,
  Label,
  Select,
  Switch,
  Table,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { sdk } from "../lib/sdk"
import {
  DIVISION_LABEL,
  type Division,
  type DivisionInfo,
  divisionProductsQueryKey,
  errorMessage,
  fetchDivisionProducts,
  rupees,
  stockText,
} from "../lib/divisions"
import { FieldInput } from "./field-input"

/**
 * The "Aqua" and "Solar" pages: that division's products (drafts too) and an
 * "Add product" form. Products added here appear on the website's Aqua / Solar
 * shop. Click a product to open Medusa's product page (images, price & stock,
 * custom fields, ...).
 */
const ALL = "all"
const NO_CATEGORY = "none"

export const DivisionPage = ({ division }: { division: Division }) => {
  const label = DIVISION_LABEL[division]
  const navigate = useNavigate()
  const { data, isLoading, isError, error } = useQuery({
    queryKey: divisionProductsQueryKey(division),
    queryFn: () => fetchDivisionProducts(division),
  })
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState(ALL)
  const [adding, setAdding] = useState(false)

  const products = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.products ?? []).filter(
      (p) =>
        (!q || p.title.toLowerCase().includes(q)) &&
        (category === ALL || (category === NO_CATEGORY ? !p.category : p.category?.id === category))
    )
  }, [data, search, category])

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h1">{label} products</Heading>
          <Text size="small" className="text-ui-fg-subtle mt-1">
            Everything here appears on the website's {label} shop (drafts stay hidden).
          </Text>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="small" variant="secondary" asChild>
            <Link to="/categories">{label} categories</Link>
          </Button>
          <Button size="small" variant="secondary" asChild>
            <Link to={`/custom-fields?division=${division}`}>{label} custom fields</Link>
          </Button>
          <Button size="small" onClick={() => setAdding(true)} disabled={!data}>
            <Plus />
            Add {label} product
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-6 py-3">
        <div className="w-full max-w-xs">
          <Input
            type="search"
            size="small"
            placeholder="Search products"
            aria-label="Search products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-56">
          <Select size="small" value={category} onValueChange={setCategory}>
            <Select.Trigger aria-label="Filter by category">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={ALL}>All categories</Select.Item>
              <Select.Item value={NO_CATEGORY}>No sub-category</Select.Item>
              {(data?.categories ?? []).map((c) => (
                <Select.Item key={c.id} value={c.id}>
                  {"— ".repeat(c.depth)}
                  {c.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <Text size="small" className="text-ui-fg-subtle ml-auto">
          {products.length} {products.length === 1 ? "product" : "products"}
        </Text>
      </div>

      {isLoading ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-8">Loading…</Text>
      ) : isError ? (
        <Text size="small" className="text-ui-fg-error px-6 py-8">{errorMessage(error)}</Text>
      ) : !data?.products.length ? (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <Text weight="plus">No {label} products yet</Text>
          <Text size="small" className="text-ui-fg-subtle max-w-md">
            Add your first {label} product. Tip: create {label} categories first (e.g.
            {division === "aqua" ? " Water Softeners, Shower Filters" : " On-Grid Kits, Inverters"}) so the website can
            show category filters.
          </Text>
          <Button size="small" onClick={() => setAdding(true)}>
            <Plus />
            Add {label} product
          </Button>
        </div>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Product</Table.HeaderCell>
              <Table.HeaderCell>Category</Table.HeaderCell>
              <Table.HeaderCell>Price</Table.HeaderCell>
              <Table.HeaderCell>Stock</Table.HeaderCell>
              <Table.HeaderCell>Status</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {products.map((p) => (
              <Table.Row key={p.id} className="cursor-pointer" onClick={() => navigate(`/products/${p.id}`)}>
                <Table.Cell>
                  <div className="flex items-center gap-3 py-1">
                    <div className="bg-ui-bg-component flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border">
                      {p.thumbnail ? (
                        <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Photo className="text-ui-fg-muted" />
                      )}
                    </div>
                    <Link
                      to={`/products/${p.id}`}
                      className="txt-compact-small-plus text-ui-fg-base hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {p.title}
                    </Link>
                  </div>
                </Table.Cell>
                <Table.Cell>{p.category?.name ?? "-"}</Table.Cell>
                <Table.Cell>{rupees(p.price)}</Table.Cell>
                <Table.Cell className={p.stock === 0 ? "text-ui-fg-error" : undefined}>{stockText(p.stock)}</Table.Cell>
                <Table.Cell>
                  <Badge size="2xsmall" color={p.status === "published" ? "green" : "grey"}>
                    {p.status === "published" ? "On website" : p.status === "draft" ? "Draft" : p.status}
                  </Badge>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}

      {data && (
        <AddProductDrawer division={division} info={data} open={adding} onOpenChange={setAdding} />
      )}
    </Container>
  )
}

type NewImage = { key: string; file: File; preview: string }
let imageKey = 0

const AddProductDrawer = ({
  division,
  info,
  open,
  onOpenChange,
}: {
  division: Division
  info: DivisionInfo
  open: boolean
  onOpenChange: (open: boolean) => void
}) => {
  const label = DIVISION_LABEL[division]
  const queryClient = useQueryClient()
  const [title, setTitle] = useState("")
  const [categoryId, setCategoryId] = useState(NO_CATEGORY)
  const [price, setPrice] = useState("")
  const [stock, setStock] = useState("")
  const [publish, setPublish] = useState(true)
  const [shortDescription, setShortDescription] = useState("")
  const [specs, setSpecs] = useState<Record<string, string>>({})
  const [images, setImages] = useState<NewImage[]>([])
  const [saving, setSaving] = useState(false)

  const reset = () => {
    images.forEach((i) => URL.revokeObjectURL(i.preview))
    setTitle("")
    setCategoryId(NO_CATEGORY)
    setPrice("")
    setStock("")
    setPublish(true)
    setShortDescription("")
    setSpecs({})
    setImages([])
  }
  // Free image previews when the page closes
  useEffect(() => () => images.forEach((i) => URL.revokeObjectURL(i.preview)), []) // eslint-disable-line react-hooks/exhaustive-deps

  const addImages = (files: FileList | null) => {
    if (!files) return
    const next = Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .map((file) => ({ key: `img-${++imageKey}`, file, preview: URL.createObjectURL(file) }))
    setImages((prev) => [...prev, ...next].slice(0, 20))
  }
  const removeImage = (key: string) =>
    setImages((prev) => {
      const gone = prev.find((i) => i.key === key)
      if (gone) URL.revokeObjectURL(gone.preview)
      return prev.filter((i) => i.key !== key)
    })

  const save = async () => {
    if (!title.trim()) return toast.error("Enter a product name")
    const priceNumber = Number(price)
    if (price.trim() === "" || !Number.isFinite(priceNumber) || priceNumber < 0) return toast.error("Enter a valid price")
    if (stock.trim() !== "" && (!Number.isInteger(Number(stock)) || Number(stock) < 0)) {
      return toast.error("Stock must be a whole number, or empty")
    }

    setSaving(true)
    try {
      // 1. Images → Cloudflare R2 (Medusa's file storage)
      let urls: string[] = []
      if (images.length) {
        const { files } = await sdk.admin.upload.create({ files: images.map((i) => i.file) })
        urls = files.map((f) => f.url)
      }
      // 2. The product
      const { product } = await sdk.client.fetch<{ product: { id: string; title: string } }>(
        `/admin/ecozynth/divisions/${division}/products`,
        {
          method: "POST",
          body: {
            title: title.trim(),
            category_id: categoryId === NO_CATEGORY ? null : categoryId,
            price: priceNumber,
            stock: stock.trim() === "" ? null : Number(stock),
            short_description: shortDescription,
            status: publish ? "published" : "draft",
            images: urls,
            specs,
          },
        }
      )
      await queryClient.invalidateQueries({ queryKey: divisionProductsQueryKey(division) })
      await queryClient.invalidateQueries({ queryKey: ["products"] })
      toast.success(`${product.title} added to ${label}`)
      reset()
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Add {label} product</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-6 overflow-y-auto">
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="ez-title" size="small" weight="plus">Product name *</Label>
            <Input id="ez-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>

          <div className="flex flex-col gap-y-2">
            <Label htmlFor="ez-category" size="small" weight="plus">Category</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <Select.Trigger id="ez-category">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={NO_CATEGORY}>{label} (no sub-category)</Select.Item>
                {info.categories.map((c) => (
                  <Select.Item key={c.id} value={c.id}>
                    {"— ".repeat(c.depth)}
                    {c.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
            {!info.categories.length && (
              <Text size="xsmall" className="text-ui-fg-subtle">
                No {label} categories yet. Add them under Products → Categories.
              </Text>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="ez-price" size="small" weight="plus">Price (INR, incl. GST) *</Label>
              <Input id="ez-price" type="number" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="ez-stock" size="small" weight="plus">In stock</Label>
              <Input
                id="ez-stock"
                type="number"
                min={0}
                step={1}
                placeholder="Not tracked"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-y-2">
            <Label htmlFor="ez-short" size="small" weight="plus">Short description</Label>
            <Textarea id="ez-short" rows={3} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} />
          </div>

          <div className="flex flex-col gap-y-3">
            <Label size="small" weight="plus">Images</Label>
            {images.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {images.map((img, i) => (
                  <div key={img.key} className="relative overflow-hidden rounded-md border">
                    <img src={img.preview} alt="" className="aspect-square w-full object-cover" />
                    {i === 0 && (
                      <Badge size="2xsmall" className="absolute left-1 top-1">Main</Badge>
                    )}
                    <IconButton
                      size="2xsmall"
                      variant="transparent"
                      className="bg-ui-bg-base absolute right-1 top-1"
                      aria-label="Remove image"
                      onClick={() => removeImage(img.key)}
                    >
                      <Trash />
                    </IconButton>
                  </div>
                ))}
              </div>
            )}
            <label className="border-ui-border-strong hover:bg-ui-bg-base-hover txt-small text-ui-fg-subtle flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center">
              <Photo />
              <span>Click to add images (the first one is the main image)</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  addImages(e.target.files)
                  e.target.value = ""
                }}
              />
            </label>
          </div>

          {info.fields.length > 0 && (
            <div className="flex flex-col gap-y-4">
              <div>
                <Heading level="h3">{label} details</Heading>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  Your {label} custom fields. Fill in what applies; empty ones are not shown on the website.
                </Text>
              </div>
              {info.fields.map((f) => (
                <FieldInput
                  key={f.key}
                  field={f}
                  value={specs[f.key] ?? ""}
                  onChange={(v) => setSpecs((prev) => ({ ...prev, [f.key]: v }))}
                />
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
            <div>
              <Label htmlFor="ez-publish" size="small" weight="plus">Show on website now</Label>
              <Text size="xsmall" className="text-ui-fg-subtle">Off = save as draft (hidden from the shop)</Text>
            </div>
            <Switch id="ez-publish" checked={publish} onCheckedChange={setPublish} />
          </div>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary" disabled={saving}>Cancel</Button>
          </Drawer.Close>
          <Button size="small" onClick={save} isLoading={saving}>Add product</Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
