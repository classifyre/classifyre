
# MetricRunDto


## Properties

Name | Type
------------ | -------------
`dataProductId` | string
`version` | string
`question` | { [key: string]: any; }
`columns` | Array&lt;{ [key: string]: any; }&gt;
`notes` | Array&lt;{ [key: string]: any; }&gt;

## Example

```typescript
import type { MetricRunDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "dataProductId": null,
  "version": null,
  "question": null,
  "columns": null,
  "notes": null,
} satisfies MetricRunDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MetricRunDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


