
# MetricQueryDto


## Properties

Name | Type
------------ | -------------
`version` | string
`metrics` | Array&lt;string&gt;
`groupBy` | [Array&lt;MetricGroupDto&gt;](MetricGroupDto.md)
`filters` | [Array&lt;MetricFilterDto&gt;](MetricFilterDto.md)
`orderBy` | [Array&lt;MetricOrderDto&gt;](MetricOrderDto.md)
`limit` | number
`format` | string

## Example

```typescript
import type { MetricQueryDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "metrics": ["order_lines.net_revenue","return_rate"],
  "groupBy": null,
  "filters": null,
  "orderBy": null,
  "limit": null,
  "format": null,
} satisfies MetricQueryDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MetricQueryDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


