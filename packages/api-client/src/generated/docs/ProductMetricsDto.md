
# ProductMetricsDto


## Properties

Name | Type
------------ | -------------
`version` | string
`isMain` | boolean
`mayEdit` | boolean
`tables` | [Array&lt;MetricTableDto&gt;](MetricTableDto.md)
`links` | [Array&lt;MetricLinkDto&gt;](MetricLinkDto.md)
`metrics` | [Array&lt;ProductMetricDto&gt;](ProductMetricDto.md)

## Example

```typescript
import type { ProductMetricsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "isMain": null,
  "mayEdit": null,
  "tables": null,
  "links": null,
  "metrics": null,
} satisfies ProductMetricsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ProductMetricsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


