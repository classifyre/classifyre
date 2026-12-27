
# NextVersionDto


## Properties

Name | Type
------------ | -------------
`version` | string
`bump` | string
`breaking` | boolean
`ports` | [Array&lt;NextVersionPortDto&gt;](NextVersionPortDto.md)
`brokenMetrics` | [Array&lt;BrokenMetricDto&gt;](BrokenMetricDto.md)
`brokenLinks` | [Array&lt;BrokenLinkDto&gt;](BrokenLinkDto.md)

## Example

```typescript
import type { NextVersionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "bump": null,
  "breaking": null,
  "ports": null,
  "brokenMetrics": null,
  "brokenLinks": null,
} satisfies NextVersionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NextVersionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


