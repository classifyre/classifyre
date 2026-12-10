
# AgentActionGroupDto


## Properties

Name | Type
------------ | -------------
`id` | string
`title` | string
`description` | string
`canRead` | boolean
`canWrite` | boolean
`hasWriteTools` | boolean
`readTools` | Array&lt;string&gt;
`writeTools` | Array&lt;string&gt;

## Example

```typescript
import type { AgentActionGroupDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "title": null,
  "description": null,
  "canRead": null,
  "canWrite": null,
  "hasWriteTools": null,
  "readTools": null,
  "writeTools": null,
} satisfies AgentActionGroupDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentActionGroupDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


