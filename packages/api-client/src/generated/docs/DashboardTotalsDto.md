
# DashboardTotalsDto


## Properties

Name | Type
------------ | -------------
`assets` | number
`governed` | number
`certified` | number
`draft` | number
`deprecated` | number
`retired` | number
`failing` | number
`unmeasured` | number
`score` | number

## Example

```typescript
import type { DashboardTotalsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assets": null,
  "governed": null,
  "certified": null,
  "draft": null,
  "deprecated": null,
  "retired": null,
  "failing": null,
  "unmeasured": null,
  "score": null,
} satisfies DashboardTotalsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DashboardTotalsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


