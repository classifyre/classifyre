
# WorkflowScanDto


## Properties

Name | Type
------------ | -------------
`detectors` | Array&lt;{ [key: string]: any; }&gt;
`customDetectors` | Array&lt;string&gt;
`rows` | number

## Example

```typescript
import type { WorkflowScanDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "detectors": null,
  "customDetectors": null,
  "rows": null,
} satisfies WorkflowScanDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowScanDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


